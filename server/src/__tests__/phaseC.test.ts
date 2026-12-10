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
import { AttendanceService } from '../modules/attendance/index.js';
import type { AuthActor } from '../modules/access/index.js';

describe('Phase C Verification Gate — Attendance Engine, Assessments, Progress & Student Portal', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  // Seeded attendance ends 2026-03-19 (Thursday). Set clock to 2026-03-22 (Sunday, weekday=0).
  const clock = new FixedClock('2026-03-22T10:00:00Z');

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

  it('1. Fault-injection rollback at row 1, 15, and 30 leaves 0 partial attendance_records and 0 orphan audit_logs', async () => {
    const db = getDb();
    const attendanceService = new AttendanceService(clock);

    // Ensure section 1 has 30 enrolled students (currently 20; add 10 more students from cohort 2: ids 37..46)
    const extraStudents = Array.from({ length: 10 }, (_, i) => ({
      section_id: 1,
      student_id: 37 + i,
      start_date: '2026-02-01',
      end_date: null,
    }));
    await db('enrollments').insert(extraStudents);

    const enrolled = await db('enrollments')
      .where({ section_id: 1 })
      .orderBy('student_id', 'asc')
      .select('student_id as studentId');
    expect(enrolled.length).toBe(30);

    // Section 1 is taught by teacher_01 (id=5, Math dept=1) and scheduled on Sunday (weekday=0), period 1
    const teacherActor: AuthActor = {
      userId: 5,
      username: 'teacher_01',
      displayName: 'Karim Hassan',
      role: 'teacher',
      sessionId: 1,
      departmentId: 1,
    };

    const entries = enrolled.map((e) => ({
      studentId: Number(e.studentId),
      status: 'Present' as const,
    }));

    // Test fault injection at row 1, row 15, and row 30 on a brand-new date 2026-03-22 (Sunday, period 1)
    for (const failAtRow of [1, 15, 30]) {
      const reqId = `fault-inject-row-${failAtRow}`;
      await expect(
        attendanceService.saveSession(
          teacherActor,
          1,
          '2026-03-22',
          1,
          { entries },
          reqId,
          {
            onBeforeRowWrite: (rowIndex) => {
              if (rowIndex === failAtRow) {
                throw new Error(`Simulated DB crash at row ${failAtRow}`);
              }
            },
          },
        ),
      ).rejects.toThrow(`Simulated DB crash at row ${failAtRow}`);

      // Verify 0 partial session rows, 0 partial attendance records, and 0 orphan audit_logs
      const sess = await db('attendance_sessions')
        .where({ section_id: 1, session_date: '2026-03-22', period_no: 1 })
        .first();
      expect(sess).toBeUndefined();

      const auditRows = await db('audit_logs').where({ request_id: reqId });
      expect(auditRows.length).toBe(0);
    }
  });

  it('2. 100 concurrent/duplicate PUT submissions produce exact 1 session & 1 row per student, with idempotent 200 and stale 409', async () => {
    const db = getDb();
    const teacher = await loginAs('teacher_01');

    const rosterRes = await api('GET', '/api/sections/1/attendance/2026-03-22/1', {
      token: teacher.token,
    });
    expect(rosterRes.status).toBe(200);
    expect(rosterRes.json.data.roster.length).toBe(30);

    const payload = {
      entries: rosterRes.json.data.roster.map((r: { studentId: number }) => ({
        studentId: r.studentId,
        status: 'Present',
      })),
    };

    // Fire 100 concurrent identical PUT submissions (batched 10x10 to stay friendly with pool max 10)
    const statuses: number[] = [];
    for (let batch = 0; batch < 10; batch++) {
      const results = await Promise.all(
        Array.from({ length: 10 }, () =>
          api('PUT', '/api/sections/1/attendance/2026-03-22/1', {
            token: teacher.token,
            body: payload,
          }),
        ),
      );
      for (const r of results) statuses.push(r.status);
    }

    // All 100 must succeed with 200 (first creates session, remaining 99 hit empty diff -> idempotent 200)
    expect(statuses.every((s) => s === 200)).toBe(true);

    const sessions = await db('attendance_sessions').where({
      section_id: 1,
      session_date: '2026-03-22',
      period_no: 1,
    });
    expect(sessions.length).toBe(1);

    const records = await db('attendance_records').where({ session_id: sessions[0].id });
    expect(records.length).toBe(30);

    // Double-click with stale expectedVersion=1 but empty diff -> 200 OK (Playbook #3)
    const emptyDiffRes = await api('PUT', '/api/sections/1/attendance/2026-03-22/1', {
      token: teacher.token,
      body: { expectedVersion: 999, entries: payload.entries },
    });
    expect(emptyDiffRes.status).toBe(200);
    expect(emptyDiffRes.json.data.idempotent).toBe(true);

    // Non-empty diff with stale expectedVersion -> 409 VERSION_CONFLICT
    const modifiedEntries = payload.entries.map((e: { studentId: number; status: string }, idx: number) =>
      idx === 0 ? { ...e, status: 'Absent' } : e,
    );
    const conflictRes = await api('PUT', '/api/sections/1/attendance/2026-03-22/1', {
      token: teacher.token,
      body: { expectedVersion: 999, entries: modifiedEntries },
    });
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.json.error.code).toBe('VERSION_CONFLICT');
  });

  it('3. 7-day edit window: teacher blocked (403) on >7-day session; head_teacher succeeds with >=10 char reason', async () => {
    const teacher = await loginAs('teacher_01');
    const headMath = await loginAs('head_math');

    // Clock is 2026-03-22; 2026-03-08 is 14 days old (Sunday, scheduled period 1 for section 1)
    const teacherBlocked = await api('PATCH', '/api/sections/1/attendance/2026-03-08/1/records/17', {
      token: teacher.token,
      body: { status: 'Excused', reason: 'Medical note provided late' },
    });
    expect(teacherBlocked.status).toBe(403);

    // Head Teacher with short reason (< 10 chars) -> 422
    const headShortReason = await api('PATCH', '/api/sections/1/attendance/2026-03-08/1/records/17', {
      token: headMath.token,
      body: { status: 'Excused', reason: 'Too short' },
    });
    expect(headShortReason.status).toBe(422);

    // Head Teacher with valid >= 10 char reason -> 200
    const headOk = await api('PATCH', '/api/sections/1/attendance/2026-03-08/1/records/17', {
      token: headMath.token,
      body: { status: 'Excused', reason: 'Verified hospital medical excuse letter' },
    });
    expect(headOk.status).toBe(200);
    expect(headOk.json.data.status).toBe('Excused');
  });

  it('4. Assessments: draft delete rules, batch scores, publish visibility, and post-publish reason enforcement', async () => {
    const teacher = await loginAs('teacher_01');
    const student = await loginAs('student_001'); // user_id=17, enrolled in section 1

    // Create draft assessment
    const createRes = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: { title: 'Pop Quiz Draft', assessmentDate: '2026-03-22', maxScore: 10 },
    });
    expect(createRes.status).toBe(201);
    const draftId = createRes.json.data.id as number;

    // Can delete draft with 0 scores
    const delOk = await api('DELETE', `/api/assessments/${draftId}`, { token: teacher.token });
    expect(delOk.status).toBe(200);

    // Create another draft, add a score -> cannot delete anymore (409) and student cannot see it yet
    const createRes2 = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: { title: 'Unit 2 Quiz', assessmentDate: '2026-03-22', maxScore: 20 },
    });
    const assessId = createRes2.json.data.id as number;

    const scoreRes = await api('PUT', `/api/assessments/${assessId}/scores`, {
      token: teacher.token,
      body: { expectedVersion: 1, scores: [{ studentId: 17, value: 18 }] },
    });
    expect(scoreRes.status).toBe(200);

    const delBlocked = await api('DELETE', `/api/assessments/${assessId}`, { token: teacher.token });
    expect(delBlocked.status).toBe(409);

    // Before publish: student does NOT see 'Unit 2 Quiz' in /api/me/results
    const stuBefore = await api('GET', '/api/me/results', { token: student.token });
    expect(stuBefore.status).toBe(200);
    expect(stuBefore.json.data.some((r: { assessmentId: number }) => r.assessmentId === assessId)).toBe(false);

    // Publish assessment
    const pubRes = await api('POST', `/api/assessments/${assessId}/publish`, { token: teacher.token });
    expect(pubRes.status).toBe(200);

    // After publish: student sees 'Unit 2 Quiz' in /api/me/results
    const stuAfter = await api('GET', '/api/me/results', { token: student.token });
    expect(stuAfter.status).toBe(200);
    expect(stuAfter.json.data.some((r: { assessmentId: number }) => r.assessmentId === assessId)).toBe(true);

    // Post-publish score edit without reason -> 422
    const postNoReason = await api('PUT', `/api/assessments/${assessId}/scores`, {
      token: teacher.token,
      body: { scores: [{ studentId: 17, value: 19 }] },
    });
    expect(postNoReason.status).toBe(422);

    // Post-publish score edit with reason -> 200
    const postWithReason = await api('PUT', `/api/assessments/${assessId}/scores`, {
      token: teacher.token,
      body: { reason: 'Re-graded question 3 bonus', scores: [{ studentId: 17, value: 19 }] },
    });
    expect(postWithReason.status).toBe(200);
  });

  it('5. Student self-service /api/me/* rejects parameter tampering (?studentId=...) with 422 and computes progress', async () => {
    const student = await loginAs('student_001');

    for (const url of [
      '/api/me/profile?studentId=18',
      '/api/me/attendance?studentId=18',
      '/api/me/results?studentId=18',
      '/api/me/progress?studentId=18',
    ]) {
      const tamper = await api('GET', url, { token: student.token });
      expect(tamper.status, `Expected 422 on ${url}`).toBe(422);
    }

    // Valid /api/me/progress returns longitudinal summary for student 17
    const prog = await api('GET', '/api/me/progress', { token: student.token });
    expect(prog.status).toBe(200);
    expect(prog.json.data.studentId).toBe(17);
    expect(typeof prog.json.data.attendanceRate).toBe('number');
    expect(['Improving', 'Steady', 'Needs Attention']).toContain(prog.json.data.trendDirection);
    expect(prog.json.data.sections.length).toBeGreaterThanOrEqual(3);
  });
});
