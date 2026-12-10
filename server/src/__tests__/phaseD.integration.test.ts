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
import type { LLMGateway } from '../modules/ai-assist/index.js';

describe('Phase D Verification Gate — Support Flags, Cases, Dashboards (<=10 SQL), CSV Export & AI Assist', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  const clock = new FixedClock('2026-03-19T10:00:00Z');
  const capturedPrompts: string[] = [];

  const mockGateway: LLMGateway = {
    async complete(_systemPrompt, userPrompt) {
      capturedPrompts.push(userPrompt);
      return { ok: false, reason: 'TIMEOUT' }; // simulates timeout -> graceful fallback
    },
  };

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
    const contentType = res.headers.get('content-type') ?? '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, data, contentType };
  }

  async function loginAs(username: string, password = 'Darb@2026!') {
    const res = await api('POST', '/api/auth/login', { body: { username, password } });
    expect(res.status).toBe(200);
    return { token: res.data.data.accessToken as string, user: res.data.data.user };
  }

  beforeAll(async () => {
    assertTestDatabase();
    await resetAndMigrateTestDb();
    await runSeedOnTestDb();

    instance = createAppWithRegistry({ clock, llmGateway: mockGateway });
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

  it('1. Dashboard query counter confirms <= 10 SQL queries per request on /teacher, /department, and /school', async () => {
    const db = getDb();
    const teacher = await loginAs('teacher_01');
    const headMath = await loginAs('head_math');
    const admin = await loginAs('admin');

    const cases = [
      { path: '/api/dashboard/teacher', token: teacher.token },
      { path: '/api/dashboard/department', token: headMath.token },
      { path: '/api/dashboard/school', token: admin.token },
    ];

    for (const c of cases) {
      let queryCount = 0;
      const listener = () => {
        queryCount += 1;
      };
      db.on('query', listener);
      try {
        const res = await api('GET', c.path, { token: c.token });
        expect(res.status).toBe(200);
        expect(res.data.data.kpis.sectionsCount).toBeGreaterThan(0);
        expect(queryCount, `Expected <= 10 SQL queries on ${c.path}, got ${queryCount}`).toBeLessThanOrEqual(10);
      } finally {
        db.off('query', listener);
      }
    }
  });

  it('2. Support flags, detail evidence drawer, Dismiss + Undo, and rule settings hierarchy', async () => {
    const headMath = await loginAs('head_math');
    const flagsRes = await api('GET', '/api/flags', { token: headMath.token });
    expect(flagsRes.status).toBe(200);
    expect(flagsRes.data.data.length).toBeGreaterThan(0);

    const firstFlag = flagsRes.data.data[0];
    // Detail endpoint returns evidence + non-diagnosis disclaimer
    const detail = await api(
      'GET',
      `/api/flags/${firstFlag.studentId}/${firstFlag.sectionId}/${firstFlag.ruleKey}`,
      { token: headMath.token },
    );
    expect(detail.status).toBe(200);
    expect(detail.data.data.disclaimer).toContain('not an academic or clinical diagnosis');
    expect(detail.data.data.evidence.length).toBeGreaterThan(0);

    // Dismiss flag
    const dismissRes = await api('POST', '/api/flag-dismissals', {
      token: headMath.token,
      body: {
        studentId: firstFlag.studentId,
        sectionId: firstFlag.sectionId,
        ruleKey: firstFlag.ruleKey,
        observedAtDismissal: firstFlag.observed,
        suppressUntil: '2026-03-26',
        reason: 'Parent meeting already scheduled',
      },
    });
    expect(dismissRes.status).toBe(201);
    const dismissalId = dismissRes.data.data.id as number;

    // Flag disappears from active list
    const afterDismiss = await api('GET', '/api/flags', { token: headMath.token });
    expect(
      afterDismiss.data.data.some(
        (f: { studentId: number; sectionId: number; ruleKey: string }) =>
          f.studentId === firstFlag.studentId &&
          f.sectionId === firstFlag.sectionId &&
          f.ruleKey === firstFlag.ruleKey,
      ),
    ).toBe(false);

    // Undo dismissal -> flag re-appears
    const undoRes = await api('DELETE', `/api/flag-dismissals/${dismissalId}`, { token: headMath.token });
    expect(undoRes.status).toBe(200);

    const afterUndo = await api('GET', '/api/flags', { token: headMath.token });
    expect(
      afterUndo.data.data.some(
        (f: { studentId: number; sectionId: number; ruleKey: string }) =>
          f.studentId === firstFlag.studentId &&
          f.sectionId === firstFlag.sectionId &&
          f.ruleKey === firstFlag.ruleKey,
      ),
    ).toBe(true);

    // Head Teacher cannot edit another department's rule settings -> 403
    const crossDeptRule = await api('PUT', '/api/rule-settings', {
      token: headMath.token,
      body: { ruleKey: 'absence_threshold', departmentId: 2, enabled: true, params: { windowDays: 14, minAbsences: 4 } },
    });
    expect(crossDeptRule.status).toBe(403);
  });

  it('3. Follow-up case lifecycle: duplicate active -> 409, close without note -> 422, teacher reopen -> 403, head reopen -> 200', async () => {
    const teacher1 = await loginAs('teacher_01'); // owns section 1
    const headMath = await loginAs('head_math');

    const createRes = await api('POST', '/api/cases', {
      token: teacher1.token,
      body: {
        studentId: 17,
        sectionId: 1,
        source: 'flag',
        ruleKey: 'absence_threshold',
        reason: '=cmd|\'/C calc\'!A0 follow-up required',
        nextAction: 'Call guardian',
        nextActionDue: '2026-03-18',
      },
    });
    expect(createRes.status).toBe(201);
    const caseId = createRes.data.data.id as number;

    // Duplicate active case for same (student, section, rule) -> 409
    const dupRes = await api('POST', '/api/cases', {
      token: teacher1.token,
      body: {
        studentId: 17,
        sectionId: 1,
        source: 'flag',
        ruleKey: 'absence_threshold',
        reason: 'Duplicate attempt',
      },
    });
    expect(dupRes.status).toBe(409);
    expect(dupRes.data.error.code).toBe('DUPLICATE_ACTIVE_CASE');

    // Close without resolutionNote -> 422
    const closeNoNote = await api('PATCH', `/api/cases/${caseId}`, {
      token: teacher1.token,
      body: { status: 'Closed' },
    });
    expect(closeNoNote.status).toBe(422);

    // Close with non-blank note -> 200
    const closeOk = await api('PATCH', `/api/cases/${caseId}`, {
      token: teacher1.token,
      body: { status: 'Closed', resolutionNote: 'Guardian met and attendance plan signed' },
    });
    expect(closeOk.status).toBe(200);

    // Teacher cannot reopen closed case -> 403
    const teacherReopen = await api('PATCH', `/api/cases/${caseId}`, {
      token: teacher1.token,
      body: { status: 'Open' },
    });
    expect(teacherReopen.status).toBe(403);

    // Head Teacher CAN reopen closed case -> 200
    const headReopen = await api('PATCH', `/api/cases/${caseId}`, {
      token: headMath.token,
      body: { status: 'Open' },
    });
    expect(headReopen.status).toBe(200);
    expect(headReopen.data.data.status).toBe('Open');
  });

  it('4. CSV export escapes formula injection prefixes, enforces SQL scope (0 out-of-scope rows), and writes audit log', async () => {
    const db = getDb();
    const headMath = await loginAs('head_math'); // Mathematics department only

    const csvRes = await api('GET', '/api/export/cases.csv', { token: headMath.token });
    expect(csvRes.status).toBe(200);
    expect(csvRes.contentType).toContain('text/csv');
    const csvText = String(csvRes.data);

    // Formula payload from test #3 MUST be neutralized with leading single quote
    expect(csvText).toContain("'=cmd|'/C calc'!A0 follow-up required");
    // Out-of-scope departments (Science, Languages) MUST NOT appear
    expect(csvText).not.toContain(',Science,');
    expect(csvText).not.toContain(',Languages,');

    // Audit log written
    const auditRow = await db('audit_logs')
      .where({ actor_id: headMath.user.id, action: 'EXPORT_CASES_CSV' })
      .first();
    expect(auditRow).toBeDefined();
  });

  it('5. AI Assist strips PII before calling LLMGateway and returns graceful fallback on timeout', async () => {
    const headMath = await loginAs('head_math');
    const flagsRes = await api('GET', '/api/flags', { token: headMath.token });
    const flag = flagsRes.data.data[0];

    capturedPrompts.length = 0;
    const draftRes = await api('POST', '/api/ai/draft-action-plan', {
      token: headMath.token,
      body: {
        studentId: flag.studentId,
        sectionId: flag.sectionId,
        ruleKey: flag.ruleKey,
        contextNote: `Please help ${flag.studentName} (${flag.studentCode}) catch up`,
      },
    });
    expect(draftRes.status).toBe(200);
    expect(draftRes.data.data.fallback).toBe(true);
    expect(draftRes.data.data.piiStripped).toBe(true);
    expect(draftRes.data.data.suggestedSteps.length).toBeGreaterThanOrEqual(2);

    // Verify ZERO PII reached the LLM gateway
    expect(capturedPrompts.length).toBe(1);
    expect(capturedPrompts[0]).not.toContain(flag.studentCode);
    expect(capturedPrompts[0]).not.toContain(flag.studentName);

    // NL filter translation fallback works cleanly
    const filterRes = await api('POST', '/api/ai/translate-filter', {
      token: headMath.token,
      body: { query: 'Show overdue open absence cases' },
    });
    expect(filterRes.status).toBe(200);
    expect(filterRes.data.data.filter).toEqual({
      overdueOnly: true,
      status: 'Open',
      ruleKey: 'absence_threshold',
    });
  });
});
