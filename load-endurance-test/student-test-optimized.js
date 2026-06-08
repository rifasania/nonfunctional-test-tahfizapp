import http from 'k6/http';
import { check, sleep, group } from 'k6';

const BASE_URL = 'https://tahfizapp.web.id';

const VUS = Number(__ENV.VUS || 1);
const ITERATIONS = Number(__ENV.ITERATIONS || 1);
const DO_WRITE = (__ENV.DO_WRITE || 'false').toLowerCase() === 'true';

export const options = {
  vus: VUS,
  iterations: ITERATIONS,
  // Jika nanti mau load test beneran, hapus vus & iterations di atas, lalu aktifkan stages ini:
  /*
  stages: [
    { duration: '30s', target: 10 },
    { duration: '1m', target: 10 },
    { duration: '30s', target: 0 },
  ],
  */
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
  },
};

// --- Fungsi Helper (Sama seperti kodemu) ---
function authHeaders(token) {
  return { headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'Authorization': `Bearer ${token}` } };
}
function jsonHeaders() {
  return { headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' } };
}
function parseJsonSafe(res, label) {
  try { return res.json(); } catch (error) { return null; }
}
function randomInt(min, max) { 
  return Math.floor(Math.random() * (max - min + 1)) + min; 
}

// --- SETUP: Login 1 Kali Saja ---
export function setup() {
  console.log('--- Melakukan Login Setup... ---');
  const payload = JSON.stringify({ email: 'student@smoke.test', password: '00000000' });
  const res = http.post(`${BASE_URL}/api/auth/login`, payload, jsonHeaders());

  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Login gagal! Status: ${res.status}`);
  }

  const body = parseJsonSafe(res, 'login');
  const token = body.token || body.data?.token;
  const userId = body.user?.id || body.data?.user?.id || body.data?.id;

  console.log(`--- Login Berhasil! Token didapat. ---`);
  return { token, userId };
}

// --- FUNGSI API ---
// (Aku persingkat bagian console.error agar kode lebih bersih, logic check-nya tetap sama)

function getStudentByUser(token, userId) {
  const res = http.get(`${BASE_URL}/api/users/students/by-user/${userId}`, authHeaders(token));
  check(res, { 'get student by user berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'student');
  return body?.id || body?.data?.student?.id || body?.data?.id;
}

function createHabitTarget(token, studentId) {
  const payload = JSON.stringify({ studentId: studentId, murojaahTarget: 3, tilawahTarget: 1 });
  const res = http.post(`${BASE_URL}/api/habits/targets`, payload, authHeaders(token));
  
  check(res, { 'buat target habits (atau sudah ada)': (r) => [200, 201, 400, 409].includes(r.status) });
  
  const body = parseJsonSafe(res, 'target');
  const targetId = body?.data?.id || body?.id; 
  
  return targetId; 
}

function updateHabitTarget(token, targetId, studentId) {
  const payload = JSON.stringify({ 
    studentId: studentId,
    murojaahTarget: 5, 
    tilawahTarget: 2 
  });
  
  // KITA UBAH URL-NYA MENGGUNAKAN studentId SESUAI TEBAKANMU
  const res = http.patch(`${BASE_URL}/api/habits/targets/${studentId}`, payload, authHeaders(token));
  
  if (res.status !== 200 && res.status !== 201) {
    console.error(`[ERROR] Edit Target Gagal! Status: ${res.status}`);
    console.error(`[ERROR] Balasan Server: ${res.body}`);
  }

  check(res, { 'edit target habits berhasil': (r) => [200, 201].includes(r.status) });
}

function createHabitLog(token, studentId) {
  const payload = JSON.stringify({ studentId: studentId, type: 'Tilawah' });
  const res = http.post(`${BASE_URL}/api/habits/logs`, payload, authHeaders(token));
  // Memaklumi status 400/409 jika hari ini sudah mengisi log (streak aman)
  check(res, { 'tambah habit log (atau sudah isi hari ini)': (r) => [200, 201, 400, 409].includes(r.status) });
}

// SKENARIO VARIASI
// --- SKENARIO UTAMA VU ---
export default function (data) {
  sleep(randomInt(1, 5));
  const { token, userId } = data;
  let studentId = null;
  let targetId = null;

  group('1. Persiapan Data', function () {
    studentId = getStudentByUser(token, userId);
  });

  if (!studentId) return;

  group('2. Lihat dashboard siswa', function () {
    const resDashboard = http.get(`${BASE_URL}/api/reports/students/${studentId}/dashboard`, authHeaders(token));
    check(resDashboard, { 'get dashboard berhasil': (r) => r.status === 200 });
  });
  sleep(randomInt(1, 3));

  // --- VARIASI PERILAKU SISWA ---
  const userBehavior = Math.random();

  if (userBehavior < 0.5) {
    // 50% Siswa: Cuma mampir lihat riwayat sidang lalu keluar (Read-Heavy)
    group('5. Riwayat Sidang', function () {
      const resSidang = http.get(`${BASE_URL}/api/reports/students/${studentId}/juz-evaluations`, authHeaders(token));
      check(resSidang, { 'get riwayat sidang berhasil': (r) => r.status === 200 });
    });
  } else if (userBehavior >= 0.5 && userBehavior < 0.8) {
    // 30% Siswa: Fokus update target harian/habits (Write-Light)
    group('4. Target Harian / Habits', function () {
      const resHabits = http.get(`${BASE_URL}/api/reports/students/${studentId}/habits`, authHeaders(token));
      check(resHabits, { 'get habits/target berhasil': (r) => r.status === 200 });
      if (DO_WRITE) {
        targetId = createHabitTarget(token, studentId);
        if (targetId) updateHabitTarget(token, targetId, studentId);
        createHabitLog(token, studentId);
      }
    });
  } else {
    // 20% Siswa: Sangat aktif, isi aktivitas mandiri (Write-Heavy)
    group('3. Aktivitas Mandiri', function () {
      const resActivities = http.get(`${BASE_URL}/api/reports/students/${studentId}/activities`, authHeaders(token));
      check(resActivities, { 'get aktivitas mandiri berhasil': (r) => r.status === 200 });
      if (DO_WRITE) {
        const payload = JSON.stringify({ studentId, dateTime: new Date().toISOString().split('T')[0], activityType: 'Tilawah', surah: 'Al-Baqarah', ayahStart: 1, ayahEnd: 5, totalPage: 2 });
        const resSelfReport = http.post(`${BASE_URL}/api/memorization/self-reports`, payload, authHeaders(token));
        check(resSelfReport, { 'tambah aktivitas mandiri berhasil': (r) => [200, 201].includes(r.status) });
      }
    });
  }
  sleep(randomInt(1, 3));
}

// --- SKENARIO UTAMA VU ---
// export default function (data) {
//   sleep(randomInt(1, 5));
//   const { token, userId } = data;
//   let studentId = null;
//   let targetId = null; // Menyimpan ID target untuk diedit/dihapus

//   group('1. Persiapan Data', function () {
//     studentId = getStudentByUser(token, userId);
//   });

//   if (!studentId) return;

//   group('2. Lihat dashboard siswa', function () {
//     const resDashboard = http.get(`${BASE_URL}/api/reports/students/${studentId}/dashboard`, authHeaders(token));
//     check(resDashboard, { 'get dashboard berhasil': (r) => r.status === 200 });
//   });
//   sleep(randomInt(1, 3)); // Jeda baca dashboard

//   group('3. Aktivitas Mandiri', function () {
//     const resActivities = http.get(`${BASE_URL}/api/reports/students/${studentId}/activities`, authHeaders(token));
//     check(resActivities, { 'get aktivitas mandiri berhasil': (r) => r.status === 200 });
    
//     if (DO_WRITE) {
//       const payload = JSON.stringify({ studentId, dateTime: new Date().toISOString().split('T')[0], activityType: 'Tilawah', surah: 'Al-Baqarah', ayahStart: 1, ayahEnd: 5, totalPage: 2 });
//       const resSelfReport = http.post(`${BASE_URL}/api/memorization/self-reports`, payload, authHeaders(token));
//       check(resSelfReport, { 'tambah aktivitas mandiri berhasil': (r) => [200, 201].includes(r.status) });
//     }
//   });
//   sleep(randomInt(1, 3));

//   group('4. Target Harian / Habits', function () {
//     const resHabits = http.get(`${BASE_URL}/api/reports/students/${studentId}/habits`, authHeaders(token));
//     check(resHabits, { 'get habits/target berhasil': (r) => r.status === 200 });
    
//     if (DO_WRITE) {
//       // 1. Buat Target
//       targetId = createHabitTarget(token, studentId);
      
//       // 2. Jika punya targetId, coba edit targetnya (Simulasi pengguna mengubah pikiran)
//       if (targetId) {
//         updateHabitTarget(token, targetId, studentId);
//       }

//       // 3. Checklist log untuk streak hari ini
//       createHabitLog(token, studentId);
//     }
//   });
//   sleep(randomInt(1, 3));

//   group('5. Riwayat Sidang', function () {
//     const resSidang = http.get(`${BASE_URL}/api/reports/students/${studentId}/juz-evaluations`, authHeaders(token));
//     check(resSidang, { 'get riwayat sidang berhasil': (r) => r.status === 200 });
//   });
  
//   sleep(randomInt(1, 3));
// }