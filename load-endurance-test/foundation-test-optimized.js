import http from 'k6/http';
import { check, sleep, group } from 'k6';

const BASE_URL = 'https://tahfizapp.web.id';

const VUS = Number(__ENV.VUS || 1);
const ITERATIONS = Number(__ENV.ITERATIONS || 1);

export const options = {
  vus: VUS,
  iterations: ITERATIONS,
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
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
function randomInt(min, max) { 
  return Math.floor(Math.random() * (max - min + 1)) + min; 
}

// --- SETUP: LOGIN 1 KALI ---
export function setup() {
  console.log('--- Melakukan Login Setup Yayasan... ---');
  // Asumsi menggunakan email smoke test standar
  const payload = JSON.stringify({ email: 'foundation@smoke.test', password: '00000000' });
  const res = http.post(`${BASE_URL}/api/auth/login`, payload, jsonHeaders());

  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Login Yayasan gagal! Status: ${res.status}`);
  }

  const body = parseJsonSafe(res, 'login');
  const token = body?.token || body?.data?.token || body?.access_token;

  console.log(`--- Login Berhasil! Token Yayasan didapat. ---`);
  return { token };
}

// --- FUNGSI API (READ) ---
function getDashboardYayasan(token) {
  const month = new Date().getMonth() + 1; // Dinamis mengikuti bulan saat ini
  const res = http.get(`${BASE_URL}/api/reports/foundation/dashboard?month=${month}`, authHeaders(token));
  check(res, { 'get dashboard yayasan berhasil': (r) => r.status === 200 });
}

function getActiveAcademicYear(token) {
  const res = http.get(`${BASE_URL}/api/academic/years/active`, authHeaders(token));
  check(res, { 'get active academic year berhasil': (r) => r.status === 200 });
}

function getAchievementChart(token) {
  const month = new Date().getMonth() + 1; 
  // Target level diset 10 sesuai kodemu, tapi bisa diacak juga kalau mau
  const res = http.get(`${BASE_URL}/api/reports/target-achievement/classes?month=${month}&level=10`, authHeaders(token));
  check(res, { 'get achievement chart berhasil': (r) => r.status === 200 });
}

// SKENARIO VARIASI
// --- SKENARIO UTAMA VU ---
export default function (data) {
  sleep(randomInt(1, 5));
  const { token } = data;

  group('1. Lihat Dashboard Yayasan', function () {
    getDashboardYayasan(token);
  });
  sleep(randomInt(1, 3));

  // --- VARIASI PERILAKU YAYASAN ---
  const foundationBehavior = Math.random();

  if (foundationBehavior < 0.5) {
    // 50% Yayasan: Mengecek grafik pencapaian secara spesifik
    group('3. Lihat Grafik Pencapaian', function () {
      getAchievementChart(token);
    });
  } else {
    // 50% Yayasan: Mengecek tahun akademik yang sedang berjalan
    group('2. Lihat Tahun Akademik Aktif', function () {
      getActiveAcademicYear(token);
    });
  }
  sleep(randomInt(1, 3));
}

// --- SKENARIO UTAMA VU ---
// export default function (data) {
//   sleep(randomInt(1, 5));
//   const { token } = data;

//   group('1. Lihat Dashboard Yayasan', function () {
//     getDashboardYayasan(token);
//   });
//   sleep(randomInt(1, 3));

//   group('2. Lihat Tahun Akademik Aktif', function () {
//     getActiveAcademicYear(token);
//   });
//   sleep(randomInt(1, 3));

//   group('3. Lihat Grafik Pencapaian', function () {
//     getAchievementChart(token);
//   });
//   sleep(randomInt(1, 3));
// }