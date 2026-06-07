import http from 'k6/http';
import { check, sleep, group } from 'k6';
import { SharedArray } from 'k6/data';

const BASE_URL = 'https://tahfizapp.web.id';

const VUS = Number(__ENV.VUS || 1);
const ITERATIONS = Number(__ENV.ITERATIONS || 1);

const DO_WRITE = (__ENV.DO_WRITE || 'false').toLowerCase() === 'true';

const CREATE_TARGET_IF_EMPTY = (__ENV.CREATE_TARGET_IF_EMPTY || 'false').toLowerCase() === 'true';

const users = new SharedArray('users-siswa', function () {
  return JSON.parse(open('./users-siswa.json'));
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
      'Accept': 'application/json',
      'Authorization': `Bearer ${token}`,
    },
  };
}

function jsonHeaders() {
  return {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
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

function login(user) {
  const payload = JSON.stringify({
    email: user.email,
    password: user.password,
  });

  const res = http.post(`${BASE_URL}/api/auth/login`, payload, jsonHeaders());

  check(res, {
    'login siswa berhasil': (r) => r.status === 200 || r.status === 201,
  });

  if (res.status !== 200 && res.status !== 201) {
    console.error(`Login gagal untuk ${user.email}. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'login');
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
    'get me berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET /api/auth/me gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'get me');
  if (!body) return null;

  const userId = pick(body, ['id', 'user.id', 'data.id', 'data.user.id']);

  if (!userId) {
    console.error(`userId tidak ditemukan dari /auth/me. body=${JSON.stringify(body).substring(0, 500)}`);
  }

  return { body, userId };
}

function getStudentByUser(token, userId) {
  const res = http.get(`${BASE_URL}/api/users/students/by-user/${userId}`, authHeaders(token));

  check(res, {
    'get student by user berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET student by user gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
    return null;
  }

  const body = parseJsonSafe(res, 'get student by user');
  if (!body) return null;

  const studentId = pick(body, ['id', 'student.id', 'data.id', 'data.student.id']);

  if (!studentId) {
    console.error(`studentId tidak ditemukan. body=${JSON.stringify(body).substring(0, 500)}`);
    return null;
  }

  return { body, studentId };
}

function getDashboard(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/dashboard`, authHeaders(token));

  check(res, {
    'dashboard siswa berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET dashboard gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

function getAcademicYears(token) {
  const res = http.get(`${BASE_URL}/api/academic/years`, authHeaders(token));

  check(res, {
    'ambil tahun akademik berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET academic years gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

function getActivities(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/activities`, authHeaders(token));

  check(res, {
    'lihat aktivitas siswa berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET activities gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

function createSelfReport(token, studentId) {
  const activityTypes = ['Tilawah', 'Murojaah'];
  const activityType = activityTypes[Math.floor(Math.random() * activityTypes.length)];

  const today = new Date().toISOString().split('T')[0];

  const payload = JSON.stringify({
    studentId: studentId,
    dateTime: today,
    activityType: activityType,
    surah: 'Al-Baqarah',
    ayahStart: 1,
    ayahEnd: 5,
    totalPage: 2,
  });

  const res = http.post(`${BASE_URL}/api/memorization/self-reports`, payload, authHeaders(token));

  check(res, {
    'tambah aktivitas mandiri berhasil': (r) => r.status === 200 || r.status === 201,
  });

  if (res.status !== 200 && res.status !== 201) {
    console.error(`POST self-reports gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 500) : ''}`);
    console.error(`Payload self-reports = ${payload}`);
  }

  return res;
}

function getHabits(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/habits`, authHeaders(token));

  check(res, {
    'lihat habits siswa berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET habits gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

function createHabitTarget(token, studentId) {
  const payload = JSON.stringify({
    studentId: studentId,
    murojaahTarget: 3,
    tilawahTarget: 1,
  });

  const res = http.post(`${BASE_URL}/api/habits/targets`, payload, authHeaders(token));

  check(res, {
    'buat target habits berhasil atau sudah ada': (r) =>
      r.status === 200 || r.status === 201 || r.status === 400 || r.status === 409,
  });

  if (![200, 201, 400, 409].includes(res.status)) {
    console.error(`POST habits target gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 500) : ''}`);
    console.error(`Payload habits target = ${payload}`);
  }

  return res;
}

function createHabitLog(token, studentId) {
  const types = ['Tilawah', 'Murojaah'];
  const type = types[Math.floor(Math.random() * types.length)];

  const payload = JSON.stringify({
    studentId: studentId,
    type: type,
  });

  const res = http.post(`${BASE_URL}/api/habits/logs`, payload, authHeaders(token));

  check(res, {
    'tambah habit log berhasil': (r) => r.status === 200 || r.status === 201,
  });

  if (res.status !== 200 && res.status !== 201) {
    console.error(`POST habits logs gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 500) : ''}`);
    console.error(`Payload habits logs = ${payload}`);
  }

  return res;
}

function getJuzEvaluations(token, studentId) {
  const res = http.get(`${BASE_URL}/api/reports/students/${studentId}/juz-evaluations`, authHeaders(token));

  check(res, {
    'lihat riwayat sidang berhasil': (r) => r.status === 200,
  });

  if (res.status !== 200) {
    console.error(`GET juz evaluations gagal. status=${res.status}, body=${res.body ? res.body.substring(0, 300) : ''}`);
  }

  return res;
}

export default function () {
  const user = getUserForVu();

  group('1. Login siswa', function () {
    console.log(`VU ${__VU} memakai akun ${user.email}`);
  });

  const loginResult = login(user);
  if (!loginResult) {
    sleep(1);
    return;
  }

  const token = loginResult.token;

  let userId = loginResult.userIdFromLogin;
  let studentId = null;

  group('2. Get me dan student by user', function () {
    const meResult = getMe(token);

    if (meResult && meResult.userId) {
      userId = meResult.userId;
    }

    if (!userId) {
      console.error('Tidak bisa lanjut karena userId tidak ditemukan.');
      return;
    }

    const studentResult = getStudentByUser(token, userId);

    if (studentResult && studentResult.studentId) {
      studentId = studentResult.studentId;
      console.log(`VU ${__VU} userId=${userId}, studentId=${studentId}`);
    }
  });

  if (!studentId) {
    sleep(1);
    return;
  }

  group('3. Lihat dashboard siswa', function () {
    getDashboard(token, studentId);
  });

  group('4. Lihat dan tambah aktivitas mandiri', function () {
    getAcademicYears(token);
    getActivities(token, studentId);

    if (DO_WRITE) {
      createSelfReport(token, studentId);
    }
  });

  group('5. Target harian / habits', function () {
    getHabits(token, studentId);

    if (CREATE_TARGET_IF_EMPTY) {
      createHabitTarget(token, studentId);
    }

    if (DO_WRITE) {
      createHabitLog(token, studentId);
    }
  });

  group('6. Lihat riwayat sidang', function () {
    getJuzEvaluations(token, studentId);
  });

  sleep(1);
}