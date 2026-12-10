import http from 'k6/http';
import { check, sleep } from 'k6';
import { Trend } from 'k6/metrics';

/**
 * DARB (دَرْب) RTC Load Verification Script (Phase F)
 * Targets:
 *  - roster_get P95 <= 500 ms
 *  - bulk_attendance_put P95 <= 800 ms
 *  - dashboard_get P95 <= 1,000 ms
 *
 * Run against a seeded local server:
 *   k6 run -e BASE_URL=http://127.0.0.1:4000 load-tests/darb-rtc.k6.js
 */

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:4000';
const PASSWORD = __ENV.DEMO_PASSWORD || 'Darb@2026!';

const rosterGetTrend = new Trend('roster_get', true);
const bulkPutTrend = new Trend('bulk_attendance_put', true);
const dashboardGetTrend = new Trend('dashboard_get', true);

export const options = {
  vus: 10,
  duration: '30s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    roster_get: ['p(95)<=500'],
    bulk_attendance_put: ['p(95)<=800'],
    dashboard_get: ['p(95)<=1000'],
  },
};

export function setup() {
  const loginTeacher = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ username: 'teacher_01', password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(loginTeacher, { 'teacher login 200': (r) => r.status === 200 });

  const loginHead = http.post(
    `${BASE_URL}/api/auth/login`,
    JSON.stringify({ username: 'head_math', password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(loginHead, { 'head login 200': (r) => r.status === 200 });

  return {
    teacherToken: loginTeacher.json('data.accessToken'),
    headToken: loginHead.json('data.accessToken'),
  };
}

export default function (data) {
  const teacherHeaders = {
    Authorization: `Bearer ${data.teacherToken}`,
    'Content-Type': 'application/json',
  };
  const headHeaders = {
    Authorization: `Bearer ${data.headToken}`,
  };

  // 1. Roster GET (target P95 <= 500 ms)
  const rosterRes = http.get(`${BASE_URL}/api/sections/1/attendance/2026-03-19/1`, {
    headers: teacherHeaders,
  });
  rosterGetTrend.add(rosterRes.timings.duration);
  check(rosterRes, { 'roster GET 200': (r) => r.status === 200 });

  // 2. Bulk Attendance PUT (idempotent payload, target P95 <= 800 ms)
  const roster = rosterRes.json('data.roster') || [];
  if (roster.length > 0) {
    const putBody = JSON.stringify({
      entries: roster.map((s) => ({ studentId: s.studentId, status: s.status })),
    });
    const putRes = http.put(`${BASE_URL}/api/sections/1/attendance/2026-03-19/1`, putBody, {
      headers: teacherHeaders,
    });
    bulkPutTrend.add(putRes.timings.duration);
    check(putRes, { 'bulk PUT 200': (r) => r.status === 200 });
  }

  // 3. Department Dashboard GET (target P95 <= 1,000 ms)
  const dashRes = http.get(`${BASE_URL}/api/dashboard/department`, { headers: headHeaders });
  dashboardGetTrend.add(dashRes.timings.duration);
  check(dashRes, { 'dashboard GET 200': (r) => r.status === 200 });

  sleep(0.5);
}
