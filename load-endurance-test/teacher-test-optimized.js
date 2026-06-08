import http from 'k6/http';
import { check, sleep, group } from 'k6';

const BASE_URL = 'https://tahfizapp.web.id';

const VUS = Number(__ENV.VUS || 1);
const ITERATIONS = Number(__ENV.ITERATIONS || 1);

const DO_WRITE = (__ENV.DO_WRITE || 'false').toLowerCase() === 'true';
const DO_EXAM = (__ENV.DO_EXAM || 'false').toLowerCase() === 'true';
const DO_EVALUATION_REQUEST = (__ENV.DO_EVALUATION_REQUEST || 'false').toLowerCase() === 'true';

export const options = {
  vus: VUS,
  iterations: ITERATIONS,
  // stages: [ { duration: '30s', target: 10 }, { duration: '1m', target: 10 }, { duration: '30s', target: 0 } ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<3000'],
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
function pick(obj, paths) {
  for (const path of paths) {
    const value = path.split('.').reduce((acc, key) => (acc === undefined || acc === null ? undefined : acc[key]), obj);
    if (value !== undefined && value !== null) return value;
  }
  return null;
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
function todayDate() { 
  return new Date().toISOString().split('T')[0]; 
}

// --- SETUP: LOGIN 1 KALI ---
export function setup() {
  console.log('--- Melakukan Login Setup Guru... ---');
  const payload = JSON.stringify({ email: 'teacher@smoke.test', password: '00000000' });
  const res = http.post(`${BASE_URL}/api/auth/login`, payload, jsonHeaders());

  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Login Guru gagal! Status: ${res.status}`);
  }

  const body = parseJsonSafe(res, 'login');
  const token = body?.token || body?.data?.token || body?.access_token;
  const userId = body?.user?.id || body?.data?.user?.id || body?.data?.id;

  console.log(`--- Login Berhasil! Token Guru didapat. ---`);
  return { token, userId };
}

// --- FUNGSI API ---
function getTeacherByUser(token, userId) {
  const res = http.get(`${BASE_URL}/api/users/teachers/by-user/${userId}`, authHeaders(token));
  check(res, { 'get teacher by user berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'teacher by user');
  return pick(body, ['id', 'teacher.id', 'data.id', 'data.teacher.id']);
}

function getTeacherDashboard(token, teacherId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/${teacherId}/dashboard`, authHeaders(token));
  check(res, { 'get dashboard guru berhasil': (r) => r.status === 200 });
}

function getTeacherGroups(token, teacherId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/${teacherId}/groups`, authHeaders(token));
  check(res, { 'get daftar kelompok berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'groups');
  const groups = pickArray(body, ['data', 'groups', 'data.groups', 'result', 'items']);
  if (!groups.length) return null;
  
  const group = groups[randomInt(0, groups.length - 1)];
  return pick(group, ['id', 'groupId', 'group.id']);
}

function getStudentsByGroup(token, groupId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/groups/${groupId}/students`, authHeaders(token));
  check(res, { 'get daftar siswa per kelompok berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'students');
  const students = pickArray(body, ['data', 'students', 'data.students', 'result', 'items']);
  if (!students.length) return null;

  const student = students[randomInt(0, students.length - 1)];
  return pick(student, ['id', 'studentId', 'student.id']);
}

function getStudentDetail(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/detail`, authHeaders(token));
  check(res, { 'get detail siswa berhasil': (r) => r.status === 200 });
}

function getStudentIdentity(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/identity`, authHeaders(token));
  check(res, { 'get identity siswa berhasil': (r) => r.status === 200 });
  return parseJsonSafe(res, 'identity');
}

function getJuzOngoing(identityBody) {
  const juz = pick(identityBody, ['juzOngoing', 'juz_ongoing', 'data.juzOngoing', 'student.juzOngoing']);
  return juz ? Number(juz) : 30;
}

function postStudentDailyActivity(token, teacherId, studentId, identityBody) {
  const payload = JSON.stringify({
    studentId, teacherId, date: todayDate(), activity: 'Ziyadah', recitationType: 'Al-Quran',
    juzNumber: getJuzOngoing(identityBody), surah: 'An-Naziat', surahNumber: 79,
    ayahStart: 21, ayahEnd: 46, status: 'Lulus', note: `DUMMY_ACTIVITY_${Date.now()}`,
  });
  const res = http.post(`${BASE_URL}/api/memorization`, payload, authHeaders(token));
  check(res, { 'input aktivitas harian berhasil': (r) => [200, 201].includes(r.status) });
}

function postExamActivity(token, teacherId, studentId) {
  const payload = JSON.stringify({
    studentId, teacherId, date: todayDate(), examType: 'UPH', coverageType: 'Juz', juz: 29,
    fluencyScore: 80, tajwidScore: 85, finalScore: 83, status: 'LULUS', note: `DUMMY_EXAM_${Date.now()}`,
  });
  const res = http.post(`${BASE_URL}/api/memorization/exams`, payload, authHeaders(token));
  check(res, { 'input exam berhasil': (r) => [200, 201].includes(r.status) });
}

function postJuzEvaluationRequest(token, teacherId, studentId) {
  const payload = JSON.stringify({ studentId, teacherId, examinerId: teacherId, juzNumber: 26, evaluationDate: todayDate() });
  const res = http.post(`${BASE_URL}/api/juz-evaluation`, payload, authHeaders(token));
  check(res, { 'ajukan sidang berhasil': (r) => [200, 201, 400, 409].includes(r.status) }); // Toleransi jika sudah pernah diajukan
}

function getRecapSetoran(token, teacherId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/${teacherId}/recap-setoran`, authHeaders(token));
  check(res, { 'get rekap setoran berhasil': (r) => r.status === 200 });
}

function getRecapSidang(token, teacherId) {
  // CATATAN: Silakan sesuaikan endpoint ini jika nama rutenya berbeda di backend
  const res = http.get(`${BASE_URL}/api/reports/teacher/${teacherId}/juz-evaluations`, authHeaders(token));
  check(res, { 'get rekap sidang berhasil': (r) => r.status === 200 });
}

// SKENARIO VARIASI
// --- SKENARIO UTAMA VU ---
export default function (data) {
  sleep(randomInt(1, 5));
  const { token, userId } = data;
  let teacherId = null, groupId = null, studentId = null, identityBody = null;

  group('1. Persiapan Data & Dashboard Guru', function () {
    teacherId = getTeacherByUser(token, userId);
    if (teacherId) getTeacherDashboard(token, teacherId);
  });

  if (!teacherId) return;
  sleep(randomInt(1, 3));

  group('3. Lihat daftar kelompok & siswa', function () {
    groupId = getTeacherGroups(token, teacherId);
    if (groupId) studentId = getStudentsByGroup(token, groupId);
    if (studentId) {
      getStudentDetail(token, studentId);
      identityBody = getStudentIdentity(token, studentId);
    }
  });

  if (!studentId) return;
  sleep(randomInt(1, 3));

  // --- VARIASI PERILAKU GURU ---
  const teacherBehavior = Math.random();

  if (teacherBehavior < 0.4) {
    // 40% Guru: Hanya lihat rekapitulasi setoran & sidang (Read-Heavy)
    group('9. Lihat Rekapitulasi', function () {
      getRecapSetoran(token, teacherId);
      getRecapSidang(token, teacherId);
    });
  } else if (teacherBehavior >= 0.4 && teacherBehavior < 0.8) {
    // 40% Guru: Sedang menyimak setoran dan input aktivitas harian
    group('6. Input Aktivitas Harian', function () {
      if (DO_WRITE) postStudentDailyActivity(token, teacherId, studentId, identityBody);
    });
  } else {
    // 20% Guru: Melakukan input ujian atau pengajuan sidang
    group('7 & 8. Input Ujian / Ajukan Sidang', function () {
      if (DO_WRITE && DO_EXAM) postExamActivity(token, teacherId, studentId);
      if (DO_WRITE && DO_EVALUATION_REQUEST) postJuzEvaluationRequest(token, teacherId, studentId);
    });
  }
  sleep(randomInt(1, 3));
}

// --- SKENARIO UTAMA VU ---
// export default function (data) {
//   sleep(randomInt(1, 5));
//   const { token, userId } = data;
//   let teacherId = null, groupId = null, studentId = null, identityBody = null;

//   group('1. Persiapan Data Guru', function () {
//     teacherId = getTeacherByUser(token, userId);
//   });

//   if (!teacherId) return;

//   group('2. Lihat dashboard guru', function () {
//     getTeacherDashboard(token, teacherId);
//   });
//   sleep(randomInt(1, 3));

//   group('3. Lihat daftar kelompok dan pilih 1', function () {
//     groupId = getTeacherGroups(token, teacherId);
//   });

//   if (!groupId) return;
//   sleep(randomInt(1, 3));

//   group('4. Lihat daftar siswa dan pilih 1', function () {
//     studentId = getStudentsByGroup(token, groupId);
//   });

//   if (!studentId) return;
//   sleep(randomInt(1, 3));

//   group('5. Lihat detail & identity siswa', function () {
//     getStudentDetail(token, studentId);
//     identityBody = getStudentIdentity(token, studentId);
//   });
//   sleep(randomInt(1, 3));

//   group('6. Input Aktivitas Harian', function () {
//     if (DO_WRITE) postStudentDailyActivity(token, teacherId, studentId, identityBody);
//   });
//   sleep(randomInt(1, 3));

//   group('7. Input Exam (Opsional)', function () {
//     if (DO_WRITE && DO_EXAM) postExamActivity(token, teacherId, studentId);
//   });
//   sleep(randomInt(1, 3));

//   group('8. Ajukan Sidang (Opsional)', function () {
//     if (DO_WRITE && DO_EVALUATION_REQUEST) postJuzEvaluationRequest(token, teacherId, studentId);
//   });
//   sleep(randomInt(1, 3));

//   group('9. Lihat Rekapitulasi (Setoran & Sidang)', function () {
//     getRecapSetoran(token, teacherId);
//     getRecapSidang(token, teacherId);
//   });
//   sleep(randomInt(1, 3));
// }