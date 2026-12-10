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

describe('Pass 3 Upgrade Verification — Self-Disable Guard, Student Goals/Upcoming/New, Bulk Dismiss & Diagnostics', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  // Clock set to 2026-03-19 (Thursday, weekday=4)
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

  it('1. Admin self-disable returns HTTP 409 SELF_DISABLE_FORBIDDEN on both PATCH and POST /disable', async () => {
    const admin = await loginAs('admin');

    const patchSelf = await api('PATCH', `/api/admin/users/${admin.user.id}`, {
      token: admin.token,
      body: { status: 'disabled' },
    });
    expect(patchSelf.status).toBe(409);
    expect(patchSelf.json.error.code).toBe('SELF_DISABLE_FORBIDDEN');
    expect(patchSelf.json.error.message).toBe('You cannot disable your own active account.');

    const postSelf = await api('POST', `/api/admin/users/${admin.user.id}/disable`, {
      token: admin.token,
      body: { reason: 'Trying to disable myself' },
    });
    expect(postSelf.status).toBe(409);
    expect(postSelf.json.error.code).toBe('SELF_DISABLE_FORBIDDEN');
    expect(postSelf.json.error.message).toBe('You cannot disable your own active account.');
  });

  it('2. Student PUT /api/me/goals & GET /api/me/progress reject injected studentId, hide drafts, and track new updates', async () => {
    const student = await loginAs('student_001'); // user_id=17, enrolled in section 1
    const teacher = await loginAs('teacher_01'); // owns section 1

    // Parameter tampering rejected with 422
    const tamperPutQuery = await api('PUT', '/api/me/goals?studentId=18', {
      token: student.token,
      body: { targetAttendancePct: 95, targetGradePct: 85 },
    });
    expect(tamperPutQuery.status).toBe(422);

    const tamperPutBody = await api('PUT', '/api/me/goals', {
      token: student.token,
      body: { studentId: 18, targetAttendancePct: 95, targetGradePct: 85 },
    });
    expect(tamperPutBody.status).toBe(422);

    const tamperProgress = await api('GET', '/api/me/progress?studentId=18', {
      token: student.token,
    });
    expect(tamperProgress.status).toBe(422);

    // Valid goal update
    const putOk = await api('PUT', '/api/me/goals', {
      token: student.token,
      body: { targetAttendancePct: 92, targetGradePct: 85 },
    });
    expect(putOk.status).toBe(200);
    expect(putOk.json.data.targetAttendancePct).toBe(92);
    expect(putOk.json.data.targetGradePct).toBe(85);

    // Create a FUTURE draft assessment and a FUTURE published assessment in section 1
    const futureDraft = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: { title: 'Secret Future Draft', assessmentDate: '2026-03-25', maxScore: 30 },
    });
    expect(futureDraft.status).toBe(201);

    const futurePub = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: { title: 'Published Final Review', assessmentDate: '2026-03-24', maxScore: 40 },
    });
    expect(futurePub.status).toBe(201);
    await api('POST', `/api/assessments/${futurePub.json.data.id}/publish`, { token: teacher.token });

    // GET /api/me/progress returns ONLY the published upcoming assessment with daysRemaining=5, NEVER the draft
    const prog = await api('GET', '/api/me/progress', { token: student.token });
    expect(prog.status).toBe(200);
    const upcomingTitles = prog.json.data.upcomingPublishedAssessments.map(
      (a: { title: string }) => a.title,
    );
    expect(upcomingTitles).toContain('Published Final Review');
    expect(upcomingTitles).not.toContain('Secret Future Draft');
    const pubItem = prog.json.data.upcomingPublishedAssessments.find(
      (a: { title: string }) => a.title === 'Published Final Review',
    );
    expect(pubItem.daysRemaining).toBe(5);

    // Acknowledge updates clears hasNewUpdates
    expect(prog.json.data.newUpdates.hasNewUpdates).toBe(true);
    const ack = await api('POST', '/api/me/acknowledge-updates', { token: student.token });
    expect(ack.status).toBe(200);

    const progAfterAck = await api('GET', '/api/me/progress', { token: student.token });
    expect(progAfterAck.json.data.newUpdates.hasNewUpdates).toBe(false);
  });

  it('3. POST /api/flags/bulk-dismiss rolls back completely on any out-of-scope item and writes AUDIT_LOGS atomically on success', async () => {
    const db = getDb();
    const headMath = await loginAs('head_math'); // Mathematics dept (sections 1..6 only)

    const flagsRes = await api('GET', '/api/flags', { token: headMath.token });
    expect(flagsRes.status).toBe(200);
    expect(flagsRes.json.data.length).toBeGreaterThanOrEqual(2);
    const [f1, f2] = flagsRes.json.data;

    const beforeDismissals = await db('flag_dismissals').count('* as cnt').first();
    const beforeAudits = await db('audit_logs')
      .where({ action: 'SUPPORT_FLAG_BULK_DISMISS' })
      .count('* as cnt')
      .first();

    // Include 1 valid Math flag + 1 out-of-scope Science section (sectionId=7) -> MUST fail & rollback!
    const failBatch = await api('POST', '/api/flags/bulk-dismiss', {
      token: headMath.token,
      body: {
        flags: [
          { studentId: f1.studentId, sectionId: f1.sectionId, ruleKey: f1.ruleKey, observedAtDismissal: f1.observed },
          { studentId: 17, sectionId: 7, ruleKey: 'absence_threshold', observedAtDismissal: 3 },
        ],
        reason: 'Atomic rollback verification test',
      },
    });
    expect(failBatch.status).toBe(404);

    // Confirm ZERO dismissals and ZERO bulk-dismiss audit logs were written
    const afterFailDismissals = await db('flag_dismissals').count('* as cnt').first();
    const afterFailAudits = await db('audit_logs')
      .where({ action: 'SUPPORT_FLAG_BULK_DISMISS' })
      .count('* as cnt')
      .first();
    expect(Number(afterFailDismissals?.cnt)).toBe(Number(beforeDismissals?.cnt));
    expect(Number(afterFailAudits?.cnt)).toBe(Number(beforeAudits?.cnt));

    // Now submit 2 valid Math flags -> succeeds atomically with 2 dismissals & 2 audit rows
    const okBatch = await api('POST', '/api/flags/bulk-dismiss', {
      token: headMath.token,
      body: {
        flags: [
          { studentId: f1.studentId, sectionId: f1.sectionId, ruleKey: f1.ruleKey, observedAtDismissal: f1.observed },
          { studentId: f2.studentId, sectionId: f2.sectionId, ruleKey: f2.ruleKey, observedAtDismissal: f2.observed },
        ],
        reason: 'Reviewed in Math department meeting',
      },
    });
    expect(okBatch.status).toBe(201);
    expect(okBatch.json.data.dismissedCount).toBe(2);

    const afterOkAudits = await db('audit_logs')
      .where({ action: 'SUPPORT_FLAG_BULK_DISMISS' })
      .count('* as cnt')
      .first();
    expect(Number(afterOkAudits?.cnt)).toBe(Number(beforeAudits?.cnt) + 2);
  });

  it('4. Admin /api/dashboard/school returns rosterHealth & Teacher /api/dashboard/teacher returns Morning Action Queue', async () => {
    const admin = await loginAs('admin');
    const teacher = await loginAs('teacher_01');

    const schoolDash = await api('GET', '/api/dashboard/school', { token: admin.token });
    expect(schoolDash.status).toBe(200);
    expect(schoolDash.json.data.rosterHealth).toBeDefined();
    expect(Array.isArray(schoolDash.json.data.rosterHealth.fullCapacitySections)).toBe(true);
    expect(Array.isArray(schoolDash.json.data.rosterHealth.unscheduledSections)).toBe(true);
    expect(Array.isArray(schoolDash.json.data.rosterHealth.unassignedTeachers)).toBe(true);

    const teacherDash = await api('GET', '/api/dashboard/teacher', { token: teacher.token });
    expect(teacherDash.status).toBe(200);
    expect(Array.isArray(teacherDash.json.data.todaySchedule)).toBe(true);
    for (const slot of teacherDash.json.data.todaySchedule) {
      expect(['Recorded', 'Pending']).toContain(slot.status);
    }
  });
});
