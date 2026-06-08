import http from 'k6/http';
import { check, sleep, group } from 'k6';

const BASE_URL = 'https://tahfizapp.web.id';

const VUS = Number(__ENV.VUS || 1);
const ITERATIONS = Number(__ENV.ITERATIONS || 1);
const DO_WRITE = (__ENV.DO_WRITE || 'false').toLowerCase() === 'true';

export const options = {
  vus: VUS,
  iterations: ITERATIONS,
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<6000'], // Naikkan menjadi 6000ms (6 detik) khusus karena ada fitur Cetak Excel
  },
};

// --- FUNGSI HELPER ---
function authHeaders(token) {
  return { headers: { 'Content-Type': 'application/json', Accept: 'application/json', Authorization: `Bearer ${token}` } };
}
function jsonHeaders() {
  return { headers: { 'Content-Type': 'application/json', Accept: 'application/json' } };
}
function parseJsonSafe(res, label) {
  try { return res.json(); } catch (error) { return null; }
}
function pickArray(obj, paths) {
  for (const path of paths) {
    const value = path.split('.').reduce((acc, key) => (acc === undefined || acc === null ? undefined : acc[key]), obj);
    if (Array.isArray(value)) return value;
  }
  return Array.isArray(obj) ? obj : [];
}
function randomInt(min, max) { 
  return Math.floor(Math.random() * (max - min + 1)) + min; 
}

// --- SETUP: LOGIN 1 KALI ---
export function setup() {
  console.log('--- Melakukan Login Setup Koordinator... ---');
  const payload = JSON.stringify({ email: 'koordinator@smoke.test', password: '00000000' });
  const res = http.post(`${BASE_URL}/api/auth/login`, payload, jsonHeaders());

  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Login Koordinator gagal! Status: ${res.status}`);
  }

  const body = parseJsonSafe(res, 'login');
  const token = body?.token || body?.data?.token || body?.access_token;

  console.log(`--- Login Berhasil! Token Koordinator didapat. ---`);
  return { token };
}

// --- FUNGSI API (READ) ---
function getDashboard(token) {
  const month = new Date().getMonth() + 1; 
  const res = http.get(`${BASE_URL}/api/reports/coordinator/dashboard?month=${month}`, authHeaders(token));
  check(res, { 'get dashboard berhasil': (r) => r.status === 200 });
}

function getProgress(token) {
  const res = http.get(`${BASE_URL}/api/reports/coordinator/progress`, authHeaders(token));
  check(res, { 'get progress berhasil': (r) => r.status === 200 });
}

// --- FUNGSI API (ACADEMIC YEAR & EXCEL) ---
function getAcademicYears(token) {
  const res = http.get(`${BASE_URL}/api/academic/years`, authHeaders(token));
  check(res, { 'get academic years berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'academic years');
  const items = pickArray(body, ['data', 'result', 'items']);
  
  if (items && items.length > 0) {
    return items[0].id || items[0].academicYearId; // Ambil tahun ajaran pertama yang tersedia
  }
  return null;
}

function exportReportExcel(token, academicYearId) {
  const semester = randomInt(1, 2); // Acak semester 1 atau 2
  const res = http.get(`${BASE_URL}/api/reports/exports/semester-report/excel?academicYearId=${academicYearId}&semester=${semester}`, authHeaders(token));
  
  check(res, { 
    'export excel berhasil (status 200)': (r) => r.status === 200,
    'response adalah file excel': (r) => r.headers['Content-Type'] && r.headers['Content-Type'].includes('spreadsheet') 
  });
}

// --- FUNGSI API (PERSETUJUAN SIDANG) ---
function getPendingEvaluations(token) {
  // MENGGUNAKAN ENDPOINT BARU SESUAI ARAHANMU
  const res = http.get(`${BASE_URL}/api/reports/coordinator/juz-evaluations/approval`, authHeaders(token));
  
  if (res.status !== 200) {
    console.error(`[ERROR] Get antrean gagal: ${res.status} - ${res.body}`);
  }

  check(res, { 'get antrean sidang berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'pending eval');
  
  // Mengambil array data (row) dari response
  return pickArray(body, ['data', 'items', 'result', 'data.items']);
}

function approveEvaluation(token, evaluationId) {
  const payload = JSON.stringify({ status: "Dijadwalkan" });
  // CATATAN: Pastikan endpoint PATCH ini benar mengarah ke ID evaluasi
  const res = http.patch(`${BASE_URL}/api/juz-evaluation/${evaluationId}/acc-schedule`, payload, authHeaders(token));
  check(res, { 'approve sidang (dijadwalkan) berhasil': (r) => [200, 201].includes(r.status) });
}

// --- FUNGSI API (CRUD TARGET) ---
function createTarget(token) {
  const payload = JSON.stringify({
    level: 12,
    month: 12,
    targetJuz: 26,
    targetSurahNumber: 48,
    targetAyahNumber: 5,
    targetSurahTilawah: "Maryam",
    description: `Target Load Test ${Date.now()}`
  });
  
  const res = http.post(`${BASE_URL}/api/academic/monthly-targets`, payload, authHeaders(token));
  check(res, { 'create target berhasil': (r) => [200, 201].includes(r.status) });
  
  if (res.status !== 200 && res.status !== 201) {
    console.error(`[ERROR] Create target gagal: ${res.status} - ${res.body}`);
  }

  const body = parseJsonSafe(res, 'create target');
  return body?.data?.id || body?.id; 
}

function deleteTarget(token, targetId) {
  const res = http.del(`${BASE_URL}/api/academic/monthly-targets/${targetId}`, null, authHeaders(token));
  check(res, { 'delete target berhasil': (r) => [200, 204].includes(r.status) });
}

// SKENARIO VARIASI
// --- SKENARIO UTAMA VU ---
export default function (data) {
  sleep(randomInt(1, 5));
  const { token } = data;
  let academicYearId = null;

  group('1. Lihat Dashboard & Progress', function () {
    getDashboard(token);
    getProgress(token);
  });
  sleep(randomInt(1, 3));

  // --- VARIASI PERILAKU KOORDINATOR ---
  const coordBehavior = Math.random();

  if (coordBehavior < 0.5) {
    // 50% Koordinator: Mengecek antrean persetujuan sidang
    group('2. Persetujuan Sidang', function () {
      const pendingList = getPendingEvaluations(token);
      if (DO_WRITE && pendingList && pendingList.length > 0 && __VU === 1) {
        approveEvaluation(token, pendingList[0].id);
      }
    });
  } else if (coordBehavior >= 0.5 && coordBehavior < 0.9) {
    // 40% Koordinator: Manajemen target bulanan
    group('3. Manajemen Target Bulanan', function () {
      if (DO_WRITE && __VU === 1) {
        const targetId = createTarget(token);
        if (targetId) deleteTarget(token, targetId);
      }
    });
  } else {
    // 10% Koordinator: Mencetak laporan spreadsheet (Fitur Terberat)
    group('4. Cetak Laporan (Spreadsheet)', function () {
      academicYearId = getAcademicYears(token);
      if (academicYearId) {
        exportReportExcel(token, academicYearId);
      }
    });
  }
  sleep(2);
}

// --- SKENARIO UTAMA VU ---
// export default function (data) {
//   sleep(randomInt(1, 5));
//   const { token } = data;
//   let academicYearId = null;

//   group('1. Lihat Dashboard & Progress', function () {
//     getDashboard(token);
//     getProgress(token);
//   });
//   sleep(randomInt(1, 3));

//   group('2. Persetujuan Sidang (Kondisional)', function () {
//     const pendingList = getPendingEvaluations(token);
    
//     // Hanya VU Koordinator ke-1 yang boleh melakukan eksekusi approve
//     if (DO_WRITE && pendingList && pendingList.length > 0 && __VU === 1) {
//       console.log(`[INFO] VU 1 mengeksekusi antrean sidang ID: ${pendingList[0].id}`);
//       approveEvaluation(token, pendingList[0].id);
//     }
//   });
//   sleep(randomInt(1, 3));

//   group('3. Manajemen Target Bulanan (Tambah lalu Hapus)', function () {
//     // HANYA VU 1 YANG MELAKUKAN CREATE/DELETE AGAR TIDAK BENTROK
//     if (DO_WRITE && __VU === 1) {
//       const targetId = createTarget(token);
      
//       if (targetId) {
//         deleteTarget(token, targetId);
//       }
//     }
//   });
//   sleep(randomInt(1, 3));

//   group('4. Cetak Laporan (Excel)', function () {
//     // Ambil ID tahun akademik dulu
//     academicYearId = getAcademicYears(token);
    
//     // Jika berhasil dapat ID, langsung download Excelnya
//     if (academicYearId) {
//       exportReportExcel(token, academicYearId);
//     }
//   });
//   sleep(2);
// }