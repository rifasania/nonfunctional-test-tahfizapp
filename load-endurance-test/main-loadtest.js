import http from 'k6/http';
import { SharedArray } from 'k6/data';
import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';

// 1. IMPORT SKENARIO UTAMA DARI FILE OPTIMIZED SEBELUMNYA
import studentScenario from './student-test-optimized.js';
import teacherScenario from './teacher-test-optimized.js';
import coordinatorScenario from './coordinator-test-optimized.js';
import adminScenario from './admin-test-optimized.js';
import foundationScenario from './foundation-test-optimized.js';

const BASE_URL = 'https://tahfizapp.web.id';

// 2. LOAD 100 AKUN DARI FILE JSON
const dataSiswa = new SharedArray('Siswa', () => JSON.parse(open('./users-siswa.json')));
const dataGuru = new SharedArray('Guru', () => JSON.parse(open('./users-guru.json')));
const dataKoord = new SharedArray('Koordinator', () => JSON.parse(open('./users-koordinator.json')));
const dataAdmin = new SharedArray('Admin', () => JSON.parse(open('./users-admin.json')));
const dataYayasan = new SharedArray('Yayasan', () => JSON.parse(open('./users-yayasan.json')));

// 3. KALKULASI VU & ITERASI PROPORSIONAL (Sesuai Rumus 1 VU = 10 Iterasi)
const TOTAL_VUS = Number(__ENV.VUS || 10);
const TOTAL_ITERS = Number(__ENV.ITERATIONS || TOTAL_VUS * 5);

export const options = {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],

  scenarios: {
    siswa: {
      executor: 'shared-iterations',
      exec: 'runSiswa',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.30)),
      iterations: Math.max(1, Math.floor(TOTAL_ITERS * 0.30)),
      maxDuration: '10m',
    },
    guru: {
      executor: 'shared-iterations',
      exec: 'runGuru',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.40)),
      iterations: Math.max(1, Math.floor(TOTAL_ITERS * 0.40)),
      maxDuration: '10m',
    },
    koordinator: {
      executor: 'shared-iterations',
      exec: 'runKoordinator',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.10)),
      iterations: Math.max(1, Math.floor(TOTAL_ITERS * 0.10)),
      maxDuration: '10m',
    },
    admin: {
      executor: 'shared-iterations',
      exec: 'runAdmin',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.10)),
      iterations: Math.max(1, Math.floor(TOTAL_ITERS * 0.10)),
      maxDuration: '10m',
    },
    yayasan: {
      executor: 'shared-iterations',
      exec: 'runYayasan',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.10)),
      iterations: Math.max(1, Math.floor(TOTAL_ITERS * 0.10)),
      maxDuration: '10m',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<3000'],
    http_req_failed: ['rate<0.05'],
  }
};

// 4. FUNGSI LOGIN DINAMIS
function loginAndGetToken(user) {
  const payload = JSON.stringify({ email: user.email, password: user.password });
  const params = { headers: { 'Content-Type': 'application/json', Accept: 'application/json' } };
  const res = http.post(`${BASE_URL}/api/auth/login`, payload, params);
  
  try {
    const body = res.json();
    const token = body?.token || body?.data?.token || body?.access_token;
    const userId = body?.user?.id || body?.data?.user?.id || body?.data?.id;
    
    if (token && userId) return { token, userId };
    return null;
  } catch (e) {
    return null;
  }
}

// 5. EKSEKUTOR SKENARIO (Membagikan Token ke Masing-Masing File)
export function runSiswa() {
  const user = dataSiswa[__VU % dataSiswa.length];
  const auth = loginAndGetToken(user);
  if (auth) studentScenario({ token: auth.token, userId: auth.userId });
}

export function runGuru() {
  const user = dataGuru[__VU % dataGuru.length];
  const auth = loginAndGetToken(user);
  if (auth) teacherScenario({ token: auth.token, userId: auth.userId });
}

export function runKoordinator() {
  const user = dataKoord[__VU % dataKoord.length];
  const auth = loginAndGetToken(user);
  if (auth) coordinatorScenario({ token: auth.token, userId: auth.userId });
}

export function runAdmin() {
  const user = dataAdmin[__VU % dataAdmin.length];
  const auth = loginAndGetToken(user);
  if (auth) adminScenario({ token: auth.token, userId: auth.userId });
}

export function runYayasan() {
  const user = dataYayasan[__VU % dataYayasan.length];
  const auth = loginAndGetToken(user);
  if (auth) foundationScenario({ token: auth.token, userId: auth.userId });
}

// 6. GENERATOR HTML REPORT UNTUK LAMPIRAN SKRIPSI
export function handleSummary(data) {
  const currentVU = __ENV.VUS || 10;
  return {
    [`report-${currentVU}vu.html`]: htmlReport(data),
  };
}