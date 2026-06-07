import http from "k6/http";
import { check, sleep } from "k6";

const adminUsers = JSON.parse(open("./users-admin.json"));

export const options = {
  vus: Number(__ENV.VUS) || 1,
  iterations: Number(__ENV.ITERATIONS) || 1,
};

const BASE_URL = "https://tahfizapp.web.id";

export default function () {
  console.log("ADMIN USERS:", JSON.stringify(adminUsers));
  const user = adminUsers[0];

  console.log("USER:", JSON.stringify(user));

  // LOGIN
  const loginPayload = JSON.stringify({
    email: user.email,
    password: user.password,
  });

  const loginRes = http.post(
    `${BASE_URL}/api/auth/login`,
    loginPayload,
    {
      headers: {
        "Content-Type": "application/json",
      },
    }
  );

  check(loginRes, {
    "login success": (r) => r.status === 200,
  });

  const token = loginRes.json("token");

  if (!token) {
    console.error("Token tidak ditemukan");
    console.log("LOGIN STATUS:", loginRes.status);
    console.log("LOGIN BODY:", loginRes.body);
    return;
  }

  const params = {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };

  sleep(1);

  // GET ME
  const meRes = http.get(`${BASE_URL}/api/auth/me`, params);

  check(meRes, {
    "get me success": (r) => r.status === 200,
  });

  sleep(1);

  // DASHBOARD
  const dashboardRes = http.get(
    `${BASE_URL}/api/reports/admin/dashboard`,
    params
  );

  check(dashboardRes, {
    "dashboard success": (r) => r.status === 200,
  });

  sleep(1);

  // MANAJEMEN USER
  const usersRes = http.get(
    `${BASE_URL}/api/reports/admin/users`,
    params
  );

  check(usersRes, {
    "users report success": (r) => r.status === 200,
  });

  sleep(1);

  // MANAJEMEN KELOMPOK
  const groupsRes = http.get(
    `${BASE_URL}/api/reports/admin/groups`,
    params
  );

  check(groupsRes, {
    "groups report success": (r) => r.status === 200,
  });

  sleep(1);

  // MANAJEMEN KELAS
  const classesRes = http.get(
    `${BASE_URL}/api/reports/admin/classes`,
    params
  );

  check(classesRes, {
    "classes report success": (r) => r.status === 200,
  });

  sleep(1);

  // SEMUA TAHUN AKADEMIK
  const academicYearsRes = http.get(
    `${BASE_URL}/api/academic/years`,
    params
  );

  check(academicYearsRes, {
    "academic years success": (r) => r.status === 200,
  });

  sleep(1);

  // TAHUN AKADEMIK AKTIF
  const activeYearRes = http.get(
    `${BASE_URL}/api/academic/years/active`,
    params
  );

  check(activeYearRes, {
    "active academic year success": (r) => r.status === 200,
  });

  sleep(1);
}