import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  vus: 1,
  duration: '20s',
};

export default function () {
  const res = http.get('https://tahfizapp.web.id/');

  check(res, {
    'Homepage bisa diakses': (r) => r.status === 200,
  });

  console.log(`status homepage = ${res.status}`);

  sleep(1);
}