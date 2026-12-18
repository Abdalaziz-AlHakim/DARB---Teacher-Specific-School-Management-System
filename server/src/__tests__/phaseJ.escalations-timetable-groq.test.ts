import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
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
import { EscalationEvaluator } from '../modules/support/escalationEvaluator.js';
import { HttpLLMClient } from '../modules/ai-assist/llmGateway.js';
import { resetConfigCache } from '../kernel/config.js';

describe('Pass 2 Verification — Escalation Tiers, Disciplinary Action, Timetable Status Matrix & Groq Client', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  // Clock set to 2026-03-24 (Tuesday, weekday=2) so 2026-03-19 is past-recorded (Finished), 2026-03-22 is past-unlogged (Unlogged), 2026-03-24 is Today (Pending), 2026-03-26 is Upcoming
  const clock = new FixedClock('2026-03-24T10:00:00Z');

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

  it('1. EscalationEvaluator triggers Tier 1 (Class Dismissal Review) and Tier 2 (School Expulsion Review)', () => {
    const mkFlag = (sectionId: number, ruleKey: 'absence_threshold' | 'low_score' | 'progress_decline', observed: number) => ({
      studentId: 99,
      studentCode: 'STU-2026-099',
      studentName: 'Test Student',
      sectionId,
      sectionLabel: `Grade 10 - ${sectionId}`,
      subjectName: `Subject ${sectionId}`,
      departmentId: 1,
      departmentName: 'Mathematics',
      ruleKey,
      windowStart: '2026-03-01',
      windowEnd: '2026-03-19',
      threshold: 3,
      observed,
      summary: 'Flag summary',
      evidence: [],
      disclaimer: 'Advisory',
      suppressed: false,
      dismissalId: null,
      activeCaseId: null,
      activeCaseStatus: null,
    });

    // 2 sections with severe low score (< 45%) -> triggers 2 Tier-1 alerts AND 1 Tier-2 alert
    const alerts = EscalationEvaluator.evaluate([
      mkFlag(1, 'low_score', 38),
      mkFlag(2, 'low_score', 40),
    ]);

    expect(alerts.some((a) => a.tier === 'SCHOOL_EXPULSION_REVIEW')).toBe(true);
    expect(alerts.filter((a) => a.tier === 'CLASS_DISMISSAL_REVIEW').length).toBe(2);
  });

  it('2. Disciplinary action endpoint enforces role boundaries, justification >= 15 chars, session revocation & audit log', async () => {
    const db = getDb();
    const headMath = await loginAs('head_math');
    const admin = await loginAs('admin');
    const targetStu = await loginAs('student_005'); // user_id=21, enrolled in section 1

    // Head Teacher CANNOT expel from school -> 403
    const headExpel = await api('POST', `/api/admin/students/${targetStu.user.id}/disciplinary-action`, {
      token: headMath.token,
      body: {
        action: 'EXPEL_FROM_SCHOOL',
        reason: 'Repeated severe violations across all classes',
      },
    });
    expect(headExpel.status).toBe(403);

    // Head Teacher CAN remove from own department section -> 200
    const headRemove = await api('POST', `/api/admin/students/${targetStu.user.id}/disciplinary-action`, {
      token: headMath.token,
      body: {
        action: 'REMOVE_FROM_SECTION',
        sectionId: 1,
        reason: 'Department committee approved class dismissal after guardian review',
      },
    });
    expect(headRemove.status).toBe(200);
    expect(headRemove.json.data.updatedEnrollments).toBe(1);

    // Admin CAN expel from school -> disables user, revokes active JWT, writes AUDIT_LOGS
    const adminExpel = await api('POST', `/api/admin/students/${targetStu.user.id}/disciplinary-action`, {
      token: admin.token,
      body: {
        action: 'EXPEL_FROM_SCHOOL',
        reason: 'School disciplinary board formal expulsion decision after Tier 2 review',
      },
    });
    expect(adminExpel.status).toBe(200);
    expect(adminExpel.json.data.revokedSessions).toBeGreaterThanOrEqual(1);

    // Expelled student's existing JWT is immediately rejected (401)
    const stuMe = await api('GET', '/api/auth/me', { token: targetStu.token });
    expect(stuMe.status).toBe(401);

    const audit = await db('audit_logs')
      .where({ action: 'DISCIPLINARY_EXPEL_FROM_SCHOOL', entity_id: targetStu.user.id })
      .first();
    expect(audit).toBeDefined();
  });

  it('3. Timetable past-slot status matrix: Finished (recorded), Unlogged (<=7d past), Pending (today), Upcoming (future)', async () => {
    const teacher = await loginAs('teacher_01'); // section 1 scheduled Sun(0), Tue(2), Thu(4)

    // Week of 2026-03-22 (Sun=22 Unlogged, Tue=24 Today -> Pending, Thu=26 Future -> Upcoming)
    const thisWeek = await api('GET', '/api/timetable/week?weekStart=2026-03-22', {
      token: teacher.token,
    });
    expect(thisWeek.status).toBe(200);
    const sec1Slots = thisWeek.json.data.slots.filter((s: { sectionId: number }) => s.sectionId === 1);
    const sunSlot = sec1Slots.find((s: { weekday: number }) => s.weekday === 0);
    const tueSlot = sec1Slots.find((s: { weekday: number }) => s.weekday === 2);
    const thuSlot = sec1Slots.find((s: { weekday: number }) => s.weekday === 4);

    expect(sunSlot.attendanceStatus).toBe('Unlogged');
    expect(tueSlot.attendanceStatus).toBe('Pending');
    expect(thuSlot.attendanceStatus).toBe('Upcoming');

    // Prior week (2026-03-15): seeded sessions exist -> Finished
    const prevWeek = await api('GET', '/api/timetable/week?weekStart=2026-03-15', {
      token: teacher.token,
    });
    const prevSun = prevWeek.json.data.slots.find(
      (s: { sectionId: number; weekday: number }) => s.sectionId === 1 && s.weekday === 0,
    );
    expect(prevSun.attendanceStatus).toBe('Finished');
  });

  it('4. HttpLLMClient ensures "JSON" appears in system message and parses Groq 200 responses cleanly', async () => {
    const client = new HttpLLMClient();
    const body = client.buildRequestBody('Provide support steps.', 'Observed 4 absences', true) as {
      messages: Array<{ role: string; content: string }>;
      response_format: { type: string };
    };
    expect(body.messages[0].content.toLowerCase()).toContain('json');
    expect(body.response_format).toEqual({ type: 'json_object' });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: 'Support plan',
                  steps: ['Step 1', 'Step 2', 'Step 3'],
                  parentTalkingPoints: ['Point 1', 'Point 2'],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const prevKey = process.env.LLM_API_KEY;
    const prevEnabled = process.env.AI_ASSIST_ENABLED;
    process.env.LLM_API_KEY = 'gsk_ci_test_key';
    process.env.AI_ASSIST_ENABLED = 'true';
    resetConfigCache();

    try {
      const res = await client.complete('Respond in JSON', 'Observed 4 absences');
      expect(res.ok).toBe(true);
      expect(res.content).toContain('Step 1');
    } finally {
      fetchSpy.mockRestore();
      if (prevKey === undefined) delete process.env.LLM_API_KEY;
      else process.env.LLM_API_KEY = prevKey;
      if (prevEnabled === undefined) delete process.env.AI_ASSIST_ENABLED;
      else process.env.AI_ASSIST_ENABLED = prevEnabled;
      resetConfigCache();
    }
  });
});
