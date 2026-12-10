import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { Server } from 'node:http';
import {
  assertTestDatabase,
  resetAndMigrateTestDb,
  runSeedOnTestDb,
  teardownTestDb,
} from './setup.js';
import { createAppWithRegistry, type DarbAppInstance } from '../app.js';
import { FixedClock } from '../kernel/clock.js';
import { LeaderboardCalculator } from '../modules/progress/leaderboardCalculator.js';

describe('Pass 3 Verification — Weighted Leaderboards & Role-Tailored Statistical Analytics', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  const clock = new FixedClock('2026-03-19T10:00:00Z');

  async function api(
    method: string,
    path: string,
    opts: { token?: string; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const json = await res.json();
    return { status: res.status, json };
  }

  async function loginAs(username: string, password = 'Darb@2026!') {
    const res = await api('POST', '/api/auth/login', { body: { username, password } });
    expect(res.status).toBe(200);
    return { token: res.json.data.accessToken as string, user: res.json.data.user };
  }

  beforeAll(async () => {
    assertTestDatabase();
    await resetAndMigrateTestDb();
    await runSeedOnTestDb();

    instance = createAppWithRegistry({ clock });
    server = await new Promise<Server>((resolve) => {
      const s = instance.app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const addr = server.address();
    if (!addr || typeof addr === 'string') throw new Error('Invalid server address');
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    server.close();
    await teardownTestDb();
  });

  it('1. Pure LeaderboardCalculator: weighted exam > small quiz, min 2 assessments, and deterministic tie-breakers', () => {
    const ranked = LeaderboardCalculator.computeRankings([
      // Only 1 published assessment -> MUST be excluded
      {
        studentId: 100,
        displayName: 'Single Quiz Student',
        studentCode: 'STU-100',
        publishedAssessmentCount: 1,
        scoreValueSum: 10,
        maxScoreSum: 10,
        totalSessions: 10,
        weightedAttendanceSum: 10,
      },
      // 10/10 quiz + 50/100 exam = 60/110 = 54.55% weighted academic
      {
        studentId: 101,
        displayName: 'Quiz Heavy Student',
        studentCode: 'STU-101',
        publishedAssessmentCount: 2,
        scoreValueSum: 60,
        maxScoreSum: 110,
        totalSessions: 10,
        weightedAttendanceSum: 10,
      },
      // 5/10 quiz + 90/100 exam = 95/110 = 86.36% weighted academic -> MUST rank #1
      {
        studentId: 102,
        displayName: 'Exam Strong Student',
        studentCode: 'STU-102',
        publishedAssessmentCount: 2,
        scoreValueSum: 95,
        maxScoreSum: 110,
        totalSessions: 10,
        weightedAttendanceSum: 10,
      },
      // Exact composite tie with studentId 104, but higher publishedAssessmentCount -> breaks tie!
      {
        studentId: 103,
        displayName: 'Tie Winner',
        studentCode: 'STU-103',
        publishedAssessmentCount: 3,
        scoreValueSum: 80,
        maxScoreSum: 100,
        totalSessions: 10,
        weightedAttendanceSum: 9,
      },
      {
        studentId: 104,
        displayName: 'Tie Runner-Up',
        studentCode: 'STU-104',
        publishedAssessmentCount: 2,
        scoreValueSum: 80,
        maxScoreSum: 100,
        totalSessions: 10,
        weightedAttendanceSum: 9,
      },
    ]);

    expect(ranked.length).toBe(4);
    expect(ranked.some((r) => r.studentId === 100)).toBe(false);
    expect(ranked[0].studentId).toBe(102);
    expect(ranked[0].badgeTier).toBe('Gold');
    expect(ranked[1].studentId).toBe(103);
    expect(ranked[2].studentId).toBe(104);
    expect(ranked[3].studentId).toBe(101);
  });

  it('2. GET /api/leaderboards/global returns Top 15 + myStanding for student without exposing rank #16+ peers', async () => {
    const student = await loginAs('student_001');
    const res = await api('GET', '/api/leaderboards/global', { token: student.token });
    expect(res.status).toBe(200);
    expect(res.json.data.entries.length).toBe(15);
    expect(res.json.data.totalEligibleStudents).toBeGreaterThan(15);
    expect(res.json.data.myStanding).toBeDefined();
    expect(res.json.data.myStanding.eligible).toBe(true);
    expect(typeof res.json.data.myStanding.rank).toBe('number');
    expect(typeof res.json.data.myStanding.percentile).toBe('number');
  });

  it('3. GET /api/leaderboards/sections/:sectionId -> 200 for enrolled student, 404 for unenrolled student', async () => {
    const student = await loginAs('student_001'); // user_id=17, cohort 0 -> enrolled in sections 1, 7, 13

    // Enrolled sections picker rejects ?studentId=... with 422
    const tamper = await api('GET', '/api/me/enrolled-sections?studentId=18', { token: student.token });
    expect(tamper.status).toBe(422);

    const enrolledList = await api('GET', '/api/me/enrolled-sections', { token: student.token });
    expect(enrolledList.status).toBe(200);
    expect(enrolledList.json.data.map((s: { sectionId: number }) => s.sectionId)).toContain(1);

    // Enrolled section 1 -> 200 OK
    const enrolledOk = await api('GET', '/api/leaderboards/sections/1', { token: student.token });
    expect(enrolledOk.status).toBe(200);
    expect(enrolledOk.json.data.entries.length).toBeGreaterThan(0);
    expect(enrolledOk.json.data.myStanding.eligible).toBe(true);

    // Unenrolled section 2 -> HTTP 404 Not Found (privacy isolation)
    const unenrolled = await api('GET', '/api/leaderboards/sections/2', { token: student.token });
    expect(unenrolled.status).toBe(404);
  });

  it('4. All 4 role-tailored statistical analytics endpoints return valid aggregates', async () => {
    const student = await loginAs('student_001');
    const teacher = await loginAs('teacher_01');
    const head = await loginAs('head_math');
    const admin = await loginAs('admin');

    const stuAn = await api('GET', '/api/me/analytics', { token: student.token });
    expect(stuAn.status).toBe(200);
    expect(stuAn.json.data.subjectComparison.length).toBeGreaterThanOrEqual(3);
    expect(stuAn.json.data.weeklyAttendanceTrend.length).toBeGreaterThan(0);

    const teaAn = await api('GET', '/api/dashboard/teacher/analytics', { token: teacher.token });
    expect(teaAn.status).toBe(200);
    expect(teaAn.json.data.scoreDistribution.length).toBe(5);

    const deptAn = await api('GET', '/api/dashboard/department/analytics', { token: head.token });
    expect(deptAn.status).toBe(200);
    expect(deptAn.json.data.subjectBenchmarks.length).toBeGreaterThan(0);

    const schoolAn = await api('GET', '/api/dashboard/school/analytics', { token: admin.token });
    expect(schoolAn.status).toBe(200);
    expect(schoolAn.json.data.departmentMatrix.length).toBeGreaterThanOrEqual(6);
    expect(schoolAn.json.data.auditActivity14d.length).toBe(14);
  });
});
