import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

export const options = {
  vus: Number(__ENV.VUS) || 1,
  iterations: Number(__ENV.ITERATIONS) || 1,
};

const BASE_URL = "https://tahfizapp.web.id";

// Load user dari file JSON
const users = new SharedArray("koordinator users", function () {
  return JSON.parse(open("./users-koordinator.json"));
});

export default function () {
  const user = users[(__VU - 1) % users.length];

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

  if (loginRes.status !== 200) {
    console.error(`Login gagal untuk ${user.email}`);
    return;
  }

  const token = loginRes.json("token");

  if (!token) {
    console.error("Token tidak ditemukan");
    return;
  }

  const params = {
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
  };

  sleep(1);

  // GET ME
  const meRes = http.get(
    `${BASE_URL}/api/auth/me`,
    params
  );

  check(meRes, {
    "get me success": (r) => r.status === 200,
  });

  sleep(1);

  // DASHBOARD
  const dashboardRes = http.get(
    `${BASE_URL}/api/reports/coordinator/dashboard?month=6`,
    params
  );

  check(dashboardRes, {
    "dashboard success": (r) => r.status === 200,
  });

  sleep(1);

  // MONITORING PROGRESS
  const progressRes = http.get(
    `${BASE_URL}/api/reports/coordinator/progress`,
    params
  );

  check(progressRes, {
    "progress success": (r) => r.status === 200,
  });

  sleep(1);

  // RIWAYAT SIDANG
  const historyRes = http.get(
    `${BASE_URL}/api/reports/coordinator/juz-evaluations/history?academicYearId=df37fd39-e357-47a5-977e-ad27160a810b`,
    params
  );

  check(historyRes, {
    "history success": (r) => r.status === 200,
  });

  sleep(1);
}