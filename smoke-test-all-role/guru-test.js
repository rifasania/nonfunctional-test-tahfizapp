import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { SharedArray } from 'k6/data';

const BASE_URL = 'https://tahfizapp.web.id';

const VUS = Number(__ENV.VUS || 1);
const ITERATIONS = Number(__ENV.ITERATIONS || 1);

const DO_WRITE = (__ENV.DO_WRITE || 'false').toLowerCase() === 'true';
const DO_EVALUATION_REQUEST = (__ENV.DO_EVALUATION_REQUEST || 'false').toLowerCase() === 'true';

const users = new SharedArray('users-guru', function () {
  return JSON.parse(open('./users-guru.json'));
});

export const options = {
  vus: VUS,
  iterations: ITERATIONS,
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<2000'],
    checks: ['rate>0.90'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(90)', 'p(95)', 'p(99)'],
};

function getUserForVu() {
  return users[(__VU - 1) % users.length];
}

function authHeaders(token) {
  return {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      Authorization: `Bearer ${token}`,
    },
  };
}

function jsonHeaders() {
  return {
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  };
}

function parseJsonSafe(res, label) {
  try {
    return res.json();
  } catch (error) {
    console.error(`${label} bukan JSON. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }
}

function pick(obj, paths) {
  for (const path of paths) {
    const value = path.split('.').reduce((acc, key) => {
      if (acc === undefined || acc === null) return undefined;
      return acc[key];
    }, obj);

    if (value !== undefined && value !== null) {
      return value;
    }
  }

  return null;
}

function pickArray(obj, paths) {
  for (const path of paths) {
    const value = path.split('.').reduce((acc, key) => {
      if (acc === undefined || acc === null) return undefined;
      return acc[key];
    }, obj);

    if (Array.isArray(value)) {
      return value;
    }
  }

  if (Array.isArray(obj)) {
    return obj;
  }

  return [];
}

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function todayDate() {
  return new Date().toISOString().split('T')[0];
}

function login(user) {
  const payload = JSON.stringify({
    email: user.email,
    password: user.password,
  });

  const res = http.post(`${BASE_URL}/api/auth/login`, payload, jsonHeaders());

  check(res, {
    'login guru berhasil': (r) => r.status === 200 || r.status === 201,
  });

  if (res.status !== 200 && res.status !== 201) {
    console.error(`Login guru gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'login guru');
  if (!body) return null;

  const token = pick(body, ['token', 'access_token', 'data.token']);
  const userId = pick(body, ['user.id', 'data.user.id', 'data.id']);

  if (!token) {
    console.error(`Token tidak ditemukan. body=${JSON.stringify(body).substring(0, 300)}`);
    return null;
  }

  return { token, userIdFromLogin: userId };
}

function getMe(token) {
  const res = http.get(`${BASE_URL}/api/auth/me`, authHeaders(token));

  check(res, {
    'get me guru berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET /api/auth/me gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'get me guru');
  if (!body) return null;

  const userId = pick(body, ['id', 'user.id', 'data.id', 'data.user.id']);

  return { body, userId };
}

function getTeacherByUser(token, userId) {
  const res = http.get(`${BASE_URL}/api/users/teachers/by-user/${userId}`, authHeaders(token));

  check(res, {
    'get teacher by user berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET teacher by user gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'get teacher by user');
  if (!body) return null;

  const teacherId = pick(body, ['id', 'teacher.id', 'data.id', 'data.teacher.id']);

  if (!teacherId) {
    console.error(`teacherId tidak ditemukan. body=${JSON.stringify(body).substring(0, 500)}`);
    return null;
  }

  return { body, teacherId };
}

function getTeacherDashboard(token, teacherId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/${teacherId}/dashboard`, authHeaders(token));

  check(res, {
    'dashboard guru berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET dashboard guru gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

function getTeacherGroups(token, teacherId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/${teacherId}/groups`, authHeaders(token));

  check(res, {
    'daftar kelompok guru berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET groups gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'groups guru');
  if (!body) return null;

  const groups = pickArray(body, ['data', 'groups', 'data.groups', 'result', 'items']);

  if (!groups.length) {
    console.error(`Daftar kelompok kosong atau format tidak dikenali. body=${JSON.stringify(body).substring(0, 500)}`);
    return { body, groups: [] };
  }

  const group = groups[randomInt(0, groups.length - 1)];
  const groupId = pick(group, ['id', 'groupId', 'group.id']);

  if (!groupId) {
    console.error(`groupId tidak ditemukan. group=${JSON.stringify(group).substring(0, 500)}`);
    return { body, groups, groupId: null };
  }

  console.log(`Dipilih groupId=${groupId}`);

  return { body, groups, groupId };
}

function getStudentsByGroup(token, groupId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/groups/${groupId}/students`, authHeaders(token));

  check(res, {
    'daftar siswa per kelompok berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET students by group gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'students by group');
  if (!body) return null;

  const students = pickArray(body, ['data', 'students', 'data.students', 'result', 'items']);

  if (!students.length) {
    console.error(`Daftar siswa kosong atau format tidak dikenali. body=${JSON.stringify(body).substring(0, 500)}`);
    return { body, students: [] };
  }

  const student = students[randomInt(0, students.length - 1)];
  const studentId = pick(student, ['id', 'studentId', 'student.id']);

  if (!studentId) {
    console.error(`studentId tidak ditemukan dari student. student=${JSON.stringify(student).substring(0, 500)}`);
    return { body, students, studentId: null };
  }

  console.log(`Dipilih studentId=${studentId}`);

  return { body, students, studentId };
}

function getStudentDetail(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/detail`, authHeaders(token));

  check(res, {
    'detail siswa berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET student detail gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

function getStudentIdentity(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/identity`, authHeaders(token));

  check(res, {
    'identity siswa berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET student identity gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'student identity');
  if (!body) return null;

  return { body };
}

function getRecapSetoran(token, teacherId) {
  const res = http.get(`${BASE_URL}/api/reports/teacher/${teacherId}/recap-setoran`, authHeaders(token));

  check(res, {
    'rekap setoran guru berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET recap setoran gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

function getJuzOngoing(identityBody) {
  const juzOngoing = pick(identityBody, [
    'juzOngoing',
    'juz_ongoing',
    'data.juzOngoing',
    'data.juz_ongoing',
    'student.juzOngoing',
    'data.student.juzOngoing',
  ]);

  if (juzOngoing) {
    return Number(juzOngoing);
  }

  return 30;
}

function postStudentDailyActivity(token, teacherId, studentId, identityBody) {
  const juzNumber = getJuzOngoing(identityBody);

  const payload = JSON.stringify({
    studentId: studentId,
    teacherId: teacherId,
    date: todayDate(),
    activity: 'Ziyadah',
    recitationType: 'Al-Quran',
    juzNumber: juzNumber,
    surah: 'An-Naziat',
    surahNumber: 79,
    ayahStart: 21,
    ayahEnd: 46,
    status: 'Lulus',
    note: `DUMMY_LOAD_TEST_GURU_${__VU}_${Date.now()}`,
  });

  const res = http.post(`${BASE_URL}/api/memorization`, payload, authHeaders(token));

  check(res, {
    'input aktivitas guru berhasil': (r) => r.status === 200 || r.status === 201,
  });

  if (res.status !== 200 && res.status !== 201) {
    console.error(`POST aktivitas guru gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 700) : ''}`);
    console.error(`Payload aktivitas guru = ${payload}`);
  }

  return res;
}

function postExamActivity(token, teacherId, studentId) {
  const payload = JSON.stringify({
    studentId: studentId,
    teacherId: teacherId,
    date: todayDate(),

    examType: 'UPH',
    coverageType: 'Juz',

    juz: 29,

    fluencyScore: 80,
    tajwidScore: 85,
    finalScore: 83,

    status: 'LULUS',
    note: `DUMMY_EXAM_LOAD_TEST_${__VU}_${Date.now()}`,
  });

  const res = http.post(`${BASE_URL}/api/memorization`, payload, authHeaders(token));

  check(res, {
    'input exam guru berhasil': (r) => r.status === 200 || r.status === 201,
  });

  if (res.status !== 200 && res.status !== 201) {
    console.error(`POST exam guru gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 700) : ''}`);
    console.error(`Payload exam guru = ${payload}`);
  }

  return res;
}

function postJuzEvaluationRequest(token, teacherId, studentId) {
  const payload = JSON.stringify({
    studentId: studentId,
    teacherId: teacherId,

    // Sementara pakai teacherId yang sama.
    // Kalau backend wajib examiner beda, nanti harus ambil examinerId dari daftar guru/penguji.
    examinerId: teacherId,

    juzNumber: 26,
    evaluationDate: todayDate(),
  });

  const res = http.post(`${BASE_URL}/api/juz-evaluation`, payload, authHeaders(token));

  check(res, {
    'ajukan sidang siswa berhasil': (r) => r.status === 200 || r.status === 201,
  });

  if (res.status !== 200 && res.status !== 201) {
    console.error(`POST ajukan sidang gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 700) : ''}`);
    console.error(`Payload ajukan sidang = ${payload}`);
  }

  return res;
}

export default function () {
  const user = getUserForVu();

  group('1. Login guru', function () {
    console.log(`VU ${__VU} memakai akun ${user.email}`);
  });

  const loginResult = login(user);
  if (!loginResult) {
    sleep(1);
    return;
  }

  const token = loginResult.token;

  let userId = loginResult.userIdFromLogin;
  let teacherId = null;
  let groupId = null;
  let studentId = null;
  let identityBody = null;

  group('2. Get me dan teacher by user', function () {
    const meResult = getMe(token);

    if (meResult && meResult.userId) {
      userId = meResult.userId;
    }

    if (!userId) {
      console.error('Tidak bisa lanjut karena userId guru tidak ditemukan.');
      return;
    }

    const teacherResult = getTeacherByUser(token, userId);

    if (teacherResult && teacherResult.teacherId) {
      teacherId = teacherResult.teacherId;
      console.log(`VU ${__VU} userId=${userId}, teacherId=${teacherId}`);
    }
  });

  if (!teacherId) {
    sleep(1);
    return;
  }

  group('3. Lihat dashboard guru', function () {
    getTeacherDashboard(token, teacherId);
  });

  group('4. Lihat daftar kelompok', function () {
    const groupResult = getTeacherGroups(token, teacherId);

    if (groupResult && groupResult.groupId) {
      groupId = groupResult.groupId;
    }
  });

  if (!groupId) {
    console.error('Tidak bisa lanjut karena groupId tidak ditemukan.');
    sleep(1);
    return;
  }

  group('5. Lihat daftar siswa tiap kelompok', function () {
    const studentsResult = getStudentsByGroup(token, groupId);

    if (studentsResult && studentsResult.studentId) {
      studentId = studentsResult.studentId;
    }
  });

  if (!studentId) {
    console.error('Tidak bisa lanjut karena studentId tidak ditemukan dari daftar siswa.');
    sleep(1);
    return;
  }

  group('6. Lihat riwayat lengkap dan identity siswa', function () {
    getStudentDetail(token, studentId);

    const identityResult = getStudentIdentity(token, studentId);
    if (identityResult && identityResult.body) {
      identityBody = identityResult.body;
    }
  });

  group('7. Input aktivitas guru', function () {
    if (DO_WRITE) {
      postStudentDailyActivity(token, teacherId, studentId, identityBody);
    }
  });

  group('8. Input exam guru opsional', function () {
    if (DO_WRITE && (__ENV.DO_EXAM || 'false').toLowerCase() === 'true') {
      postExamActivity(token, teacherId, studentId);
    }
  });

  group('9. Ajukan sidang siswa opsional', function () {
    if (DO_EVALUATION_REQUEST) {
      postJuzEvaluationRequest(token, teacherId, studentId);
    }
  });

  group('10. Lihat rekap setoran guru', function () {
    getRecapSetoran(token, teacherId);
  });

  sleep(1);
}