import http from 'k6/http';
import { SharedArray } from 'k6/data';
import { htmlReport } from 'https://raw.githubusercontent.com/benc-uk/k6-reporter/main/dist/bundle.js';

import studentScenario from './student-test-optimized.js';
import teacherScenario from './teacher-test-optimized.js';
import coordinatorScenario from './coordinator-test-optimized.js';
import adminScenario from './admin-test-optimized.js';
import foundationScenario from './foundation-test-optimized.js';

const BASE_URL = 'https://tahfizapp.web.id';

const dataSiswa = new SharedArray('Siswa', () => JSON.parse(open('./users-siswa.json')));
const dataGuru = new SharedArray('Guru', () => JSON.parse(open('./users-guru.json')));
const dataKoord = new SharedArray('Koordinator', () => JSON.parse(open('./users-koordinator.json')));
const dataAdmin = new SharedArray('Admin', () => JSON.parse(open('./users-admin.json')));
const dataYayasan = new SharedArray('Yayasan', () => JSON.parse(open('./users-yayasan.json')));

// Default ke 25 VU dan durasi 1 jam jika tidak diisi
const TOTAL_VUS = Number(__ENV.VUS || 25); 
const DURATION = __ENV.DURATION || '1h'; 

export const options = {
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
  scenarios: {
    siswa: {
      executor: 'constant-vus',
      exec: 'runSiswa',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.30)),
      duration: DURATION,
    },
    guru: {
      executor: 'constant-vus',
      exec: 'runGuru',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.40)),
      duration: DURATION,
    },
    koordinator: {
      executor: 'constant-vus',
      exec: 'runKoordinator',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.10)),
      duration: DURATION,
    },
    admin: {
      executor: 'constant-vus',
      exec: 'runAdmin',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.10)),
      duration: DURATION,
    },
    yayasan: {
      executor: 'constant-vus',
      exec: 'runYayasan',
      vus: Math.max(1, Math.floor(TOTAL_VUS * 0.10)),
      duration: DURATION,
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<3000'],
    http_req_failed: ['rate<0.05'],
  }
};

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

export function handleSummary(data) {
  return {
    [`report-endurance.html`]: htmlReport(data),
  };
}