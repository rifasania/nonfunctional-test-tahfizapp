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
  console.log('--- Melakukan Login Setup Admin... ---');
  const payload = JSON.stringify({ email: 'admin@smoke.test', password: '00000000' });
  const res = http.post(`${BASE_URL}/api/auth/login`, payload, jsonHeaders());

  if (res.status !== 200 && res.status !== 201) {
    throw new Error(`Login Admin gagal! Status: ${res.status}`);
  }

  const body = parseJsonSafe(res, 'login');
  const token = body?.token || body?.data?.token || body?.access_token;
  return { token };
}

// --- FUNGSI API (READ UMUM) ---
function getDashboardAdmin(token) {
  const res = http.get(`${BASE_URL}/api/reports/admin/dashboard`, authHeaders(token));
  check(res, { 'get dashboard admin berhasil': (r) => r.status === 200 });
}
function getUsersAdmin(token) {
  const res = http.get(`${BASE_URL}/api/reports/admin/users`, authHeaders(token));
  check(res, { 'get users report berhasil': (r) => r.status === 200 });
}
function getGroupsAdmin(token) {
  const res = http.get(`${BASE_URL}/api/reports/admin/groups`, authHeaders(token));
  check(res, { 'get groups report berhasil': (r) => r.status === 200 });
}
function getClassesAdmin(token) {
  const res = http.get(`${BASE_URL}/api/reports/admin/classes`, authHeaders(token));
  check(res, { 'get classes report berhasil': (r) => r.status === 200 });
}

// --- FUNGSI API (CRUD USER) ---
function createUser(token) {
  const payload = JSON.stringify({
    name: `LOAD_TEST_USER_${__VU}_${Date.now()}`,
    email: `loadtest_${__VU}_${Date.now()}@dummy.test`,
    role: 'Koordinator',
    password: 'password123'
  });
  const res = http.post(`${BASE_URL}/api/users`, payload, authHeaders(token));
  check(res, { 'create user berhasil': (r) => [200, 201].includes(r.status) });
  const body = parseJsonSafe(res, 'create user');
  return body?.data?.userId || body?.data?.id || body?.id;
}
function editUser(token, userId) {
  const payload = JSON.stringify({ name: `EDITED_LOAD_TEST_${Date.now()}` });
  const res = http.patch(`${BASE_URL}/api/users/${userId}`, payload, authHeaders(token));
  check(res, { 'edit user berhasil': (r) => [200, 201].includes(r.status) });
}
function deactivateUser(token, userId) {
  const res = http.patch(`${BASE_URL}/api/users/${userId}/deactivate`, JSON.stringify({}), authHeaders(token));
  check(res, { 'deactivate user berhasil': (r) => [200, 201].includes(r.status) });
}

// --- FUNGSI API (CRUD KELOMPOK & ANGGOTA) ---
function getRandomTeacher(token) {
  const res = http.get(`${BASE_URL}/api/users/teachers`, authHeaders(token));
  const body = parseJsonSafe(res, 'get teachers');
  const teachers = pickArray(body, ['data', 'items', 'result']);
  return teachers.length > 0 ? (teachers[randomInt(0, teachers.length - 1)].id || teachers[randomInt(0, teachers.length - 1)].userId) : null;
}
function createGroup(token, teacherId) {
  const payload = JSON.stringify({ groupName: `LOAD_TEST_GROUP_${Date.now()}`, teacherId: teacherId });
  const res = http.post(`${BASE_URL}/api/academic/groups`, payload, authHeaders(token));
  check(res, { 'create group berhasil': (r) => [200, 201].includes(r.status) });
  const body = parseJsonSafe(res, 'create group');
  return body?.data?.id || body?.id;
}
function editGroup(token, groupId) {
  const payload = JSON.stringify({ groupName: `EDITED_GROUP_${Date.now()}` });
  const res = http.patch(`${BASE_URL}/api/academic/groups/${groupId}`, payload, authHeaders(token));
  check(res, { 'edit group berhasil': (r) => [200, 201].includes(r.status) });
}
function deleteGroup(token, groupId) {
  const res = http.del(`${BASE_URL}/api/academic/groups/${groupId}`, null, authHeaders(token));
  check(res, { 'delete group berhasil': (r) => [200, 204].includes(r.status) });
}
function getStudentToAssignGroup(token, groupId) {
  const res = http.get(`${BASE_URL}/api/reports/admin/group-assign-data?groupId=${groupId}`, authHeaders(token));
  check(res, { 'get group assign data berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'get group assign');
  
  // PERBAIKAN DI SINI: Kita spesifik mencari "availableStudents"
  const students = pickArray(body, ['availableStudents', 'data.availableStudents']);
  return students.length > 0 ? students[0].id : null;
}
function assignGroupMember(token, groupId, studentId) {
  // Asumsi payload-nya butuh ID student
  const payload = JSON.stringify({ studentId: studentId });
  const res = http.post(`${BASE_URL}/api/academic/groups/${groupId}/members`, payload, authHeaders(token));
  check(res, { 'assign group member berhasil': (r) => [200, 201].includes(r.status) });
}
function unassignGroupMember(token, groupId, studentId) {
  const res = http.del(`${BASE_URL}/api/academic/groups/${groupId}/members/${studentId}`, null, authHeaders(token));
  check(res, { 'unassign group member berhasil': (r) => [200, 204].includes(r.status) });
}

// --- FUNGSI API (CRUD KELAS & ANGGOTA) ---
function getRandomAdvisor(token) {
  const res = http.get(`${BASE_URL}/api/academic/class-advisors`, authHeaders(token));
  const body = parseJsonSafe(res, 'get advisors');
  const advisors = pickArray(body, ['data', 'items', 'result']);
  return advisors.length > 0 ? (advisors[randomInt(0, advisors.length - 1)].id || advisors[randomInt(0, advisors.length - 1)].userId) : null;
}
function createClass(token, advisorId) {
  const payload = JSON.stringify({ className: `LOAD_TEST_CLASS_${Date.now()}`, level: 12, classAdvisorId: advisorId });
  const res = http.post(`${BASE_URL}/api/academic/classes`, payload, authHeaders(token));
  check(res, { 'create class berhasil': (r) => [200, 201].includes(r.status) });
  const body = parseJsonSafe(res, 'create class');
  return body?.data?.classId || body?.data?.id || body?.id;
}
function editClass(token, classId) {
  const payload = JSON.stringify({ className: `EDITED_CLASS_${Date.now()}` });
  const res = http.patch(`${BASE_URL}/api/academic/classes/${classId}`, payload, authHeaders(token));
  check(res, { 'edit class berhasil': (r) => [200, 201].includes(r.status) });
}
function deleteClass(token, classId) {
  const res = http.del(`${BASE_URL}/api/academic/classes/${classId}`, null, authHeaders(token));
  check(res, { 'delete class berhasil': (r) => [200, 204].includes(r.status) });
}
function getStudentToAssignClass(token, classId) {
  const res = http.get(`${BASE_URL}/api/reports/admin/class-assign-data?classId=${classId}`, authHeaders(token));
  check(res, { 'get class assign data berhasil': (r) => r.status === 200 });
  const body = parseJsonSafe(res, 'get class assign');
  
  // PERBAIKAN DI SINI: Kita spesifik mencari "availableStudents"
  const students = pickArray(body, ['availableStudents', 'data.availableStudents']);
  return students.length > 0 ? students[0].id : null;
}
function assignClassMember(token, classId, studentId) {
  const payload = JSON.stringify({ studentId: studentId });
  const res = http.post(`${BASE_URL}/api/academic/classes/${classId}/members`, payload, authHeaders(token));
  check(res, { 'assign class member berhasil': (r) => [200, 201].includes(r.status) });
}
function unassignClassMember(token, classId, studentId) {
  const res = http.del(`${BASE_URL}/api/academic/classes/${classId}/members/${studentId}`, null, authHeaders(token));
  check(res, { 'unassign class member berhasil': (r) => [200, 204].includes(r.status) });
}

// SKENARIO VARIASI
// --- SKENARIO UTAMA VU ---
export default function (data) {
  sleep(randomInt(1, 5));
  const { token } = data;

  group('1. Lihat Dashboard Admin', function () {
    getDashboardAdmin(token);
  });
  sleep(randomInt(1, 3));

  // --- VARIASI PERILAKU ADMIN ---
  const adminBehavior = Math.random();

  if (adminBehavior < 0.6) {
    // 60% Waktu Admin: Hanya melihat-lihat daftar user, kelompok, dan kelas tanpa mengubah data
    group('2. Read Only Management', function () {
      getUsersAdmin(token);
      getGroupsAdmin(token);
      getClassesAdmin(token);
    });
  } else if (adminBehavior >= 0.6 && adminBehavior < 0.8) {
    // 20% Waktu Admin: Mengelola User
    group('2. Manajemen User (Write)', function () {
      getUsersAdmin(token);
      if (DO_WRITE) {
        const userId = createUser(token);
        if (userId) { editUser(token, userId); deactivateUser(token, userId); }
      }
    });
  } else {
    // 20% Waktu Admin: Mengelola Kelompok/Kelas
    group('3 & 4. Manajemen Akademik (Write)', function () {
      getGroupsAdmin(token);
      getClassesAdmin(token);
      if (DO_WRITE) {
        const teacherId = getRandomTeacher(token);
        if (teacherId) {
          const groupId = createGroup(token, teacherId);
          if (groupId) deleteGroup(token, groupId); // Disederhanakan untuk cegah bottleneck
        }
      }
    });
  }
  sleep(randomInt(1, 3));
}

// --- SKENARIO UTAMA VU ---
// export default function (data) {
//   sleep(randomInt(1, 5));

//   const { token } = data;

//   group('1. Lihat Dashboard', function () {
//     getDashboardAdmin(token);
//   });
//   sleep(randomInt(1, 3));

//   group('2. Manajemen User', function () {
//     getUsersAdmin(token);
    
//     if (DO_WRITE) {
//       const userId = createUser(token);
//       if (userId) {
//         editUser(token, userId);
//         deactivateUser(token, userId);
//       }
//     }
//   });
//   sleep(randomInt(1, 3));

//   group('3. Manajemen Kelompok & Anggota', function () {
//     getGroupsAdmin(token);

//     if (DO_WRITE) {
//       const teacherId = getRandomTeacher(token);
//       if (teacherId) {
//         // A. Buat Kelompok Baru
//         const groupId = createGroup(token, teacherId);
        
//         if (groupId) {
//           // B. Edit Kelompok
//           editGroup(token, groupId);

//           // C. Kelola Anggota Kelompok
//           const memberIdGroup = getStudentToAssignGroup(token, groupId);
//           if (memberIdGroup) {
//             assignGroupMember(token, groupId, memberIdGroup);
//             unassignGroupMember(token, groupId, memberIdGroup);
//           }

//           // D. Hapus Kelompok
//           deleteGroup(token, groupId);
//         }
//       }
//     }
//   });
//   sleep(randomInt(1, 3));

//   group('4. Manajemen Kelas & Anggota', function () {
//     getClassesAdmin(token);

//     if (DO_WRITE) {
//       const advisorId = getRandomAdvisor(token);
//       if (advisorId) {
//         // A. Buat Kelas Baru
//         const classId = createClass(token, advisorId);
        
//         if (classId) {
//           // B. Edit Kelas
//           editClass(token, classId);

//           // C. Kelola Anggota Kelas
//           const memberIdClass = getStudentToAssignClass(token, classId);
//           if (memberIdClass) {
//             assignClassMember(token, classId, memberIdClass);
//             unassignClassMember(token, classId, memberIdClass);
//           }

//           // D. Hapus Kelas
//           deleteClass(token, classId);
//         }
//       }
//     }
//   });
//   sleep(randomInt(1, 3));
// }