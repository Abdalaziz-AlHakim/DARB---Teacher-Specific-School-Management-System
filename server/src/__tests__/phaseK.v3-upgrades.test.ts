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
import { getDb } from '../kernel/db.js';

describe('V3 Upgrades Verification — V&V Defects, Assessment Grading, Anonymized Leaderboards, 2Q Reset, Admin Handover & Pagination', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  const clock = new FixedClock('2026-03-24T10:00:00Z'); // Tuesday

  async function api(
    method: string,
    path: string,
    opts: { token?: string; body?: unknown; ip?: string } = {},
  ) {
    const headers: Record<string, string> = {};
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.ip) headers['X-Forwarded-For'] = opts.ip;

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

  it('1. V&V Defects: rejects maxScore <=0, >100 (101), and decimals (8.9999); marks >7d unrecorded timetable slot as Unrecorded (Closed)', async () => {
    const teacher = await loginAs('teacher_01');

    for (const badScore of [0, -5, 101, 8.9999]) {
      const badRes = await api('POST', '/api/sections/1/assessments', {
        token: teacher.token,
        body: {
          title: `Bad Score ${badScore}`,
          startDate: '2026-03-24',
          dueDate: '2026-03-30',
          maxScore: badScore,
        },
      });
      expect(badRes.status).toBe(422);
    }

    // dueDate < startDate -> 422
    const badDates = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: {
        title: 'Inverted Dates',
        startDate: '2026-03-30',
        dueDate: '2026-03-24',
        maxScore: 50,
      },
    });
    expect(badDates.status).toBe(422);

    // Past week > 7 days ago with NO attendance session (week of 2026-01-04 is before seeded range)
    const oldWeek = await api('GET', '/api/timetable/week?weekStart=2026-01-04', {
      token: teacher.token,
    });
    expect(oldWeek.status).toBe(200);
    const oldSlot = oldWeek.json.data.slots.find((s: { sectionId: number }) => s.sectionId === 1);
    expect(oldSlot.attendanceStatus).toBe('Unrecorded');
    expect(oldSlot.attendanceSubLabel).toBe('Closed');
  });

  it('2. Assessment Lifecycle: locks grading before startDate (409), allows batch score PUT on/after startDate, and enforces post-release reason', async () => {
    const teacher = await loginAs('teacher_01');

    // Create future-start assessment (2026-04-01 > today 2026-03-24)
    const futureRes = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: {
        title: 'Future April Quiz',
        startDate: '2026-04-01',
        dueDate: '2026-04-08',
        maxScore: 20,
      },
    });
    expect(futureRes.status).toBe(201);
    expect(futureRes.json.data.gradingWindowStatus).toBe('Upcoming');
    const futureId = futureRes.json.data.id as number;

    // Attempt to save scores before startDate -> 409 ASSESSMENT_NOT_STARTED
    const lockedRes = await api('PUT', `/api/sections/1/assessments/${futureId}/scores`, {
      token: teacher.token,
      body: { scores: [{ studentId: 17, value: 18 }] },
    });
    expect(lockedRes.status).toBe(409);
    expect(lockedRes.json.error.code).toBe('ASSESSMENT_NOT_STARTED');

    // Create active-window assessment (startDate = 2026-03-20, dueDate = 2026-03-22 -> Past Due, still gradable!)
    const activeRes = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: {
        title: 'Late Grading Lab',
        startDate: '2026-03-20',
        dueDate: '2026-03-22',
        maxScore: 50,
      },
    });
    expect(activeRes.status).toBe(201);
    expect(activeRes.json.data.gradingWindowStatus).toBe('Past Due');
    const activeId = activeRes.json.data.id as number;

    // Publish first, then enter initial scores
    const pub = await api('POST', `/api/assessments/${activeId}/publish`, { token: teacher.token });
    expect(pub.status).toBe(200);

    const firstSave = await api('PUT', `/api/sections/1/assessments/${activeId}/scores`, {
      token: teacher.token,
      body: { scores: [{ studentId: 17, value: 44 }] },
    });
    expect(firstSave.status).toBe(200);

    // Subsequent post-release edit WITHOUT reason -> 422
    const editNoReason = await api('PUT', `/api/sections/1/assessments/${activeId}/scores`, {
      token: teacher.token,
      body: { scores: [{ studentId: 17, value: 46 }] },
    });
    expect(editNoReason.status).toBe(422);

    // Subsequent post-release edit WITH reason >= 5 chars -> 200
    const editWithReason = await api('PUT', `/api/sections/1/assessments/${activeId}/scores`, {
      token: teacher.token,
      body: {
        reason: 'Re-graded Question 2 after rubric review',
        scores: [{ studentId: 17, value: 46 }],
      },
    });
    expect(editWithReason.status).toBe(200);
  });

  it('3. Privacy-Preserving Leaderboards: Top-15 cap on both boards + zero peer PII in student JSON payload', async () => {
    const student = await loginAs('student_001');
    const teacher = await loginAs('teacher_01');

    const [stuGlobal, stuSection, teaSection] = await Promise.all([
      api('GET', '/api/leaderboards/global', { token: student.token }),
      api('GET', '/api/leaderboards/sections/1', { token: student.token }),
      api('GET', '/api/leaderboards/sections/1', { token: teacher.token }),
    ]);

    expect(stuGlobal.status).toBe(200);
    expect(stuSection.status).toBe(200);
    expect(teaSection.status).toBe(200);

    expect(stuGlobal.json.data.entries.length).toBeLessThanOrEqual(15);
    expect(stuSection.json.data.entries.length).toBeLessThanOrEqual(15);
    expect(teaSection.json.data.entries.length).toBeLessThanOrEqual(15);

    // Verify student receives NO peer names or peer studentCodes anywhere in entries
    for (const row of [...stuGlobal.json.data.entries, ...stuSection.json.data.entries]) {
      if (row.isCurrentUser) {
        expect(row.displayName).toBe(student.user.displayName);
        expect(row.studentCode).toBe(student.user.studentCode);
      } else {
        expect(row.displayName).toBe(`Student #${row.rank}`);
        expect(row.studentCode).toBeNull();
        expect(row.studentId).toBeNull();
      }
    }

    // Staff still sees real student names & codes
    expect(teaSection.json.data.entries[0].studentCode).toMatch(/^STU-/);
    expect(teaSection.json.data.entries[0].displayName).not.toMatch(/^Student #/);
  });

  it('4. 2-Question Password Reset Verification: wrong answer -> 401, 3 failures -> 429, valid answers -> unique RST-2026-XXXX code in Admin queue', async () => {
    // Step 1: Lookup returns prompts & options only (no hashes)
    const lookup = await api('POST', '/api/auth/password-reset/lookup', {
      body: { username: 'student_001', studentCode: 'STU-2026-001' },
    });
    expect(lookup.status).toBe(200);
    expect(lookup.json.data.configured).toBe(true);
    expect(lookup.json.data.mcqOptions.length).toBe(4);
    expect(JSON.stringify(lookup.json.data)).not.toContain('hash');

    // Step 2 (Valid): Both answers match seeded defaults ('Cairo' & 'true') -> 201 + unique requestCode
    const verifyOk = await api('POST', '/api/auth/password-reset/verify', {
      body: {
        username: 'student_001',
        studentCode: 'STU-2026-001',
        mcqAnswer: 'Cairo',
        tfAnswer: 'true',
      },
    });
    expect(verifyOk.status).toBe(201);
    expect(verifyOk.json.data.requestCode).toMatch(/^RST-2026-[A-Z0-9]{4}$/);
    expect(verifyOk.json.data.verificationStatus).toBe('verified');

    // Admin sees verified ticket with requestCode
    const admin = await loginAs('admin');
    const queue = await api('GET', '/api/admin/password-reset-requests', { token: admin.token });
    expect(queue.status).toBe(200);
    const matching = queue.json.data.find(
      (r: { requestCode: string }) => r.requestCode === verifyOk.json.data.requestCode,
    );
    expect(matching).toBeDefined();
    expect(matching.verificationStatus).toBe('verified');

    // Step 2 (Negative + Rate Limit): 3 failed attempts -> 401, 4th attempt -> 429
    for (let i = 0; i < 3; i++) {
      const bad = await api('POST', '/api/auth/password-reset/verify', {
        body: {
          username: 'student_002',
          mcqAnswer: 'Luxor',
          tfAnswer: 'false',
        },
      });
      expect(bad.status).toBe(401);
    }
    const locked = await api('POST', '/api/auth/password-reset/verify', {
      body: {
        username: 'student_002',
        mcqAnswer: 'Cairo',
        tfAnswer: 'true',
      },
    });
    expect(locked.status).toBe(429);
  });

  it('5. Admin User Custody Pagination, Search & Details Drawer endpoint', async () => {
    const admin = await loginAs('admin');

    const page1 = await api('GET', '/api/admin/users?page=1&pageSize=25', { token: admin.token });
    expect(page1.status).toBe(200);
    expect(page1.json.data.length).toBe(25);
    expect(page1.json.meta.totalCount).toBeGreaterThan(100);
    expect(page1.json.meta.totalPages).toBeGreaterThanOrEqual(5);

    const search = await api('GET', '/api/admin/users?q=STU-2026-001', { token: admin.token });
    expect(search.status).toBe(200);
    expect(search.json.data.length).toBe(1);
    expect(search.json.data[0].username).toBe('student_001');

    const detail = await api('GET', `/api/admin/users/${search.json.data[0].id}`, {
      token: admin.token,
    });
    expect(detail.status).toBe(200);
    expect(detail.json.data.securityQuestionsConfigured).toBe(true);
    expect(detail.json.data.sections.length).toBeGreaterThan(0);
  });

  it('6. Single-Admin Succession / Role Handover: atomic transfer retires Admin 1 permanently and revokes sessions', async () => {
    const db = getDb();
    const admin1 = await loginAs('admin');

    // Atomic handover
    const handover = await api('POST', '/api/admin/handover', {
      token: admin1.token,
      body: {
        currentPassword: 'Darb@2026!',
        successorUsername: 'admin_successor',
        successorDisplayName: 'Eng. Successor Admin',
        temporaryPassword: 'Successor@2026!',
        confirmRetire: true,
      },
    });
    expect(handover.status).toBe(200);
    expect(handover.json.data.successor.username).toBe('admin_successor');

    // Admin 1's old token is immediately revoked
    const oldMe = await api('GET', '/api/auth/me', { token: admin1.token });
    expect(oldMe.status).toBe(401);

    // Admin 2 can sign in immediately with mustChangePassword=true
    const admin2 = await loginAs('admin_successor', 'Successor@2026!');
    expect(admin2.user.role).toBe('admin');
    expect(admin2.user.mustChangePassword).toBe(true);

    // Trying to re-enable retired Admin 1 -> 409 RETIRED_ADMIN_IMMUTABLE
    const reenable = await api('PATCH', `/api/admin/users/${admin1.user.id}`, {
      token: admin2.token,
      body: { status: 'active', reason: 'Attempt to reactivate retired admin' },
    });
    expect(reenable.status).toBe(409);
    expect(reenable.json.error.code).toBe('RETIRED_ADMIN_IMMUTABLE');

    // Audit log contains ADMIN_HANDOVER
    const audit = await db('audit_logs').where({ action: 'ADMIN_HANDOVER' }).first();
    expect(audit).toBeDefined();
  });
});
