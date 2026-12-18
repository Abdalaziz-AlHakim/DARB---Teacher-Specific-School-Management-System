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
import { LeaderboardCalculator } from '../modules/progress/leaderboardCalculator.js';
import { PIIStripper } from '../modules/ai-assist/piiStripper.js';
import { createAiRateLimiter } from '../modules/ai-assist/aiAssistRoutes.js';

describe('V4 Hardening Verification — Past-Due Audit, gapToTop15, 24h Reset TTL, Handover Audit, PIIStripper & AI Rate Limit', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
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

  it('1. PIIStripper strips student names, codes, emails, phones, usernames, and internal IDs', () => {
    const raw =
      'Student Mariam El-Shenawy (STU-2026-004, student_004, mariam@school.edu, +20 100-555-1234, studentId: 20, user_id=20, ID #42) missed class.';
    const stripped = PIIStripper.stripText(raw, {
      studentName: 'Mariam El-Shenawy',
      studentCode: 'STU-2026-004',
      username: 'student_004',
    });

    expect(stripped).not.toContain('Mariam');
    expect(stripped).not.toContain('El-Shenawy');
    expect(stripped).not.toContain('STU-2026-004');
    expect(stripped).not.toContain('student_004');
    expect(stripped).not.toContain('mariam@school.edu');
    expect(stripped).not.toContain('555-1234');
    expect(stripped).not.toContain('studentId: 20');
    expect(stripped).not.toContain('user_id=20');
    expect(stripped).not.toContain('ID #42');
    expect(stripped).toContain('[STUDENT]');
    expect(stripped).toContain('[CODE]');
    expect(stripped).toContain('[EMAIL]');
    expect(stripped).toContain('[ID]');
  });

  it('2. LeaderboardCalculator computes exact gapToTop15 for students ranked outside Top 15', () => {
    const candidates = Array.from({ length: 20 }, (_, i) => ({
      studentId: i + 1,
      displayName: `Student ${i + 1}`,
      studentCode: `STU-2026-${String(i + 1).padStart(3, '0')}`,
      publishedAssessmentCount: 3,
      scoreValueSum: 100 - i * 2, // 100, 98, ..., 62
      maxScoreSum: 100,
      totalSessions: 10,
      weightedAttendanceSum: 10,
    }));
    const ranked = LeaderboardCalculator.computeRankings(candidates);
    const rank15 = ranked[14];
    const rank20Standing = LeaderboardCalculator.computeMyStanding(ranked, 20);
    const rank5Standing = LeaderboardCalculator.computeMyStanding(ranked, 5);

    expect(rank20Standing.rank).toBe(20);
    expect(rank20Standing.gapToTop15).toBeCloseTo(rank15.compositeScore - ranked[19].compositeScore, 2);
    expect(rank20Standing.gapToTop15).toBeGreaterThan(0);
    expect(rank5Standing.gapToTop15).toBe(0);
  });

  it('3. Past-due score entry records pastDue: true and dueDate in AUDIT_LOGS', async () => {
    const db = getDb();
    const teacher = await loginAs('teacher_01');

    const created = await api('POST', '/api/sections/1/assessments', {
      token: teacher.token,
      body: {
        title: 'Past-Due Audit Test',
        startDate: '2026-03-18',
        dueDate: '2026-03-20',
        maxScore: 40,
      },
    });
    expect(created.status).toBe(201);
    const id = created.json.data.id as number;

    const saved = await api('PUT', `/api/sections/1/assessments/${id}/scores`, {
      token: teacher.token,
      body: { scores: [{ studentId: 17, value: 35 }] },
    });
    expect(saved.status).toBe(200);
    expect(saved.json.data.pastDue).toBe(true);
    expect(saved.json.data.dueDate).toBe('2026-03-20');

    const audit = await db('audit_logs')
      .where({ entity_type: 'assessment', entity_id: id, action: 'ASSESSMENT_SCORES_SAVED' })
      .orderBy('id', 'desc')
      .first();
    expect(audit).toBeDefined();
    const newVal = typeof audit.new_value === 'string' ? JSON.parse(audit.new_value) : audit.new_value;
    expect(newVal.pastDue).toBe(true);
    expect(newVal.dueDate).toBe('2026-03-20');
  });

  it('4. Password reset request_code enforces 24-hour TTL, single-use replay rejection, and Admin search by code', async () => {
    const db = getDb();
    const admin = await loginAs('admin');

    // Create a verified reset request
    const verify = await api('POST', '/api/auth/password-reset/verify', {
      body: { username: 'student_001', studentCode: 'STU-2026-001', mcqAnswer: 'Cairo', tfAnswer: 'true' },
    });
    expect(verify.status).toBe(201);
    const code = verify.json.data.requestCode as string;

    // Admin searches by request_code
    const search = await api('GET', `/api/admin/password-reset-requests?q=${code}`, { token: admin.token });
    expect(search.status).toBe(200);
    expect(search.json.data.length).toBe(1);
    expect(search.json.data[0].requestCode).toBe(code);
    expect(search.json.data[0].isExpired).toBe(false);
    const ticketId = search.json.data[0].id as number;

    // Backdate created_at by 25 hours -> must reject with 409 RESET_REQUEST_EXPIRED
    await db('password_reset_requests')
      .where({ id: ticketId })
      .update({ created_at: '2026-03-23 08:00:00' });

    const expiredRes = await api('POST', `/api/admin/password-reset-requests/${ticketId}/complete`, {
      token: admin.token,
      body: { action: 'Completed', temporaryPassword: 'TempReset@2026!' },
    });
    expect(expiredRes.status).toBe(409);
    expect(expiredRes.json.error.code).toBe('RESET_REQUEST_EXPIRED');

    // Restore timestamp within 24h, complete once -> 200, replay -> 409 RESET_REQUEST_ALREADY_RESOLVED
    await db('password_reset_requests')
      .where({ id: ticketId })
      .update({ created_at: '2026-03-24 09:00:00' });

    const okRes = await api('POST', `/api/admin/password-reset-requests/${ticketId}/complete`, {
      token: admin.token,
      body: { action: 'Completed', temporaryPassword: 'TempReset@2026!' },
    });
    expect(okRes.status).toBe(200);

    const replayRes = await api('POST', `/api/admin/password-reset-requests/${ticketId}/complete`, {
      token: admin.token,
      body: { action: 'Completed', temporaryPassword: 'TempReset2@2026!' },
    });
    expect(replayRes.status).toBe(409);
    expect(replayRes.json.error.code).toBe('RESET_REQUEST_ALREADY_RESOLVED');
  });

  it('5. AI per-actor rate limiter blocks after max requests and /api/ai/trend-digest returns aggregate-only output (zero PII)', async () => {
    // Unit-check per-actor rate limiter (max 2 requests)
    const limiter = createAiRateLimiter(clock, 2);
    const errors: unknown[] = [];
    const next = (err?: unknown) => {
      if (err) errors.push(err);
    };
    const fakeReq = { user: { userId: 999 } } as never;
    const fakeRes = {} as never;

    limiter(fakeReq, fakeRes, next);
    limiter(fakeReq, fakeRes, next);
    limiter(fakeReq, fakeRes, next); // 3rd -> 429
    expect(errors.length).toBe(1);
    expect((errors[0] as { statusCode?: number }).statusCode).toBe(429);

    // Aggregate-only trend digest
    const head = await loginAs('head_math');
    const digest = await api('POST', '/api/ai/trend-digest', { token: head.token });
    expect(digest.status).toBe(200);
    expect(digest.json.data.piiStripped).toBe(true);
    expect(typeof digest.json.data.headline).toBe('string');
    expect(JSON.stringify(digest.json.data)).not.toMatch(/STU-2026-\d{3}/);
  });

  it('6. ADMIN_HANDOVER audit log explicitly records both retiredAdminId and newAdminId', async () => {
    const db = getDb();
    const admin1 = await loginAs('admin');

    const res = await api('POST', '/api/admin/handover', {
      token: admin1.token,
      body: {
        currentPassword: 'Darb@2026!',
        successorUsername: 'admin_v4_next',
        successorDisplayName: 'Successor Admin V4',
        temporaryPassword: 'NextAdmin@2026!',
        confirmRetire: true,
      },
    });
    expect(res.status).toBe(200);

    const audit = await db('audit_logs')
      .where({ action: 'ADMIN_HANDOVER' })
      .orderBy('id', 'desc')
      .first();
    expect(audit).toBeDefined();
    const newVal = typeof audit.new_value === 'string' ? JSON.parse(audit.new_value) : audit.new_value;
    expect(newVal.retiredAdminId).toBe(admin1.user.id);
    expect(newVal.newAdminId).toBe(res.json.data.successor.id);
  });
});
