import http from "k6/http";
import { check, sleep } from "k6";
import { SharedArray } from "k6/data";

export const options = {
  vus: Number(__ENV.VUS) || 1,
  iterations: Number(__ENV.ITERATIONS) || 1,
};

const BASE_URL = "https://tahfizapp.web.id";

// Load akun yayasan
const users = new SharedArray("yayasan users", function () {
  return JSON.parse(open("./users-yayasan.json"));
});

export default function () {
  // Ambil user berdasarkan VU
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
    console.error(
      `Login gagal (${user.email}) - Status: ${loginRes.status}`
    );
    console.error(loginRes.body);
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

  // DASHBOARD YAYASAN
  const dashboardRes = http.get(
    `${BASE_URL}/api/reports/foundation/dashboard?month=6`,
    params
  );

  check(dashboardRes, {
    "dashboard success": (r) => r.status === 200,
  });

  sleep(1);

  // TAHUN AKADEMIK AKTIF
  const academicYearRes = http.get(
    `${BASE_URL}/api/academic/years/active`,
    params
  );

  check(academicYearRes, {
    "active academic year success": (r) => r.status === 200,
  });

  sleep(1);

  // GRAFIK PENCAPAIAN LEVEL 10
  const achievementRes = http.get(
    `${BASE_URL}/api/reports/target-achievement/classes?month=6&level=10`,
    params
  );

  check(achievementRes, {
    "achievement chart success": (r) => r.status === 200,
  });

  sleep(1);
}