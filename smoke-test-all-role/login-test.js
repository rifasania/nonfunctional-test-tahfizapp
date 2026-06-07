import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '10s',
};

const BASE_URL = 'https://tahfizapp.web.id';

export default function () {
  const email = __ENV.TEST_EMAIL;
  const password = __ENV.TEST_PASSWORD;

  if (!email || !password) {
    throw new Error('Set TEST_EMAIL dan TEST_PASSWORD melalui environment variable.');
  }

  const payload = JSON.stringify({
    email: email,
    password: password,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
    },
  };

  const res = http.post(`${BASE_URL}/api/auth/login`, payload, params);

  console.log(`status login = ${res.status}`);
  console.log(`response login = ${res.body ? res.body.substring(0, 500) : ''}`);

  check(res, {
    'Login berhasil': (r) => r.status === 200 || r.status === 201,
    'Response berupa JSON': (r) => {
      try {
        r.json();
        return true;
      } catch (e) {
        return false;
      }
    },
  });

  sleep(1);
}