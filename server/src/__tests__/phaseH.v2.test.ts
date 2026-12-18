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
import { HttpLLMClient } from '../modules/ai-assist/llmGateway.js';

describe('Pass 3 Verification — Multi-Role Creation, Remote Reset Handoff, Weekly Timetable & Groq Payload', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  const clock = new FixedClock('2026-03-19T10:00:00Z'); // Thursday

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

  it('1. POST /api/admin/users creates all 4 roles with mustChangePassword=true, enrollments, and head assignment', async () => {
    const db = getDb();
    const admin = await loginAs('admin');

    // Student with initial section enrollment
    const stuRes = await api('POST', '/api/admin/users', {
      token: admin.token,
      body: {
        username: 'new_student_1',
        displayName: 'New Student One',
        temporaryPassword: 'TempUser@2026!',
        role: 'student',
        studentCode: 'STU-2026-999',
        sectionIds: [1],
      },
    });
    expect(stuRes.status).toBe(201);
    expect(stuRes.json.data.mustChangePassword).toBe(true);
    expect(stuRes.json.data.enrolledSectionIds).toEqual([1]);

    // Teacher
    const teaRes = await api('POST', '/api/admin/users', {
      token: admin.token,
      body: {
        username: 'new_teacher_1',
        displayName: 'New Teacher One',
        temporaryPassword: 'TempUser@2026!',
        role: 'teacher',
        departmentId: 1,
      },
    });
    expect(teaRes.status).toBe(201);

    // Head Teacher with assignAsDepartmentHead=true updates departments.head_user_id atomically
    const headRes = await api('POST', '/api/admin/users', {
      token: admin.token,
      body: {
        username: 'new_head_1',
        displayName: 'New Math Head',
        temporaryPassword: 'TempUser@2026!',
        role: 'head_teacher',
        departmentId: 1,
        assignAsDepartmentHead: true,
      },
    });
    expect(headRes.status).toBe(201);
    const dept1 = await db('departments').where({ id: 1 }).first();
    expect(Number(dept1.head_user_id)).toBe(headRes.json.data.id);

    // Admin (Single-Admin Invariant: creating a second active admin is rejected with 409)
    const admRes = await api('POST', '/api/admin/users', {
      token: admin.token,
      body: {
        username: 'new_admin_1',
        displayName: 'Second Admin',
        temporaryPassword: 'TempUser@2026!',
        role: 'admin',
      },
    });
    expect(admRes.status).toBe(409);
    expect(admRes.json.error.code).toBe('SINGLE_ADMIN_ENFORCED');

    // First-login mandatory password update flow for new_student_1
    const firstLogin = await loginAs('new_student_1', 'TempUser@2026!');
    expect(firstLogin.user.mustChangePassword).toBe(true);

    const setPrivate = await api('POST', '/api/auth/complete-first-login-password', {
      token: firstLogin.token,
      body: { currentPassword: 'TempUser@2026!', newPassword: 'PrivatePass@2026!' },
    });
    expect(setPrivate.status).toBe(200);

    const relogin = await loginAs('new_student_1', 'PrivatePass@2026!');
    expect(relogin.user.mustChangePassword).toBe(false);
  });

  it('2. Remote password reset request (202 generic + 429 rate limit), Admin handoff completion & session revocation', async () => {
    const admin = await loginAs('admin');
    const teacher = await loginAs('teacher_05');

    // Submit 1st request (known user) -> generic 202
    const req1 = await api('POST', '/api/auth/password-reset-requests', {
      body: { username: 'teacher_05', verificationNote: 'Science teacher, lost password' },
    });
    expect(req1.status).toBe(202);
    expect(req1.json.data.message).toContain('If the account exists');

    // Submit 2nd request (unknown user) -> identical generic 202 (no username enumeration)
    const req2 = await api('POST', '/api/auth/password-reset-requests', {
      body: { username: 'nonexistent_user_xyz', verificationNote: 'Testing unknown' },
    });
    expect(req2.status).toBe(202);

    // Submit 3rd request -> 202; 4th request within 15 min from same IP -> 429
    const req3 = await api('POST', '/api/auth/password-reset-requests', {
      body: { username: 'student_002', verificationNote: 'Need help' },
    });
    expect(req3.status).toBe(202);

    const req4 = await api('POST', '/api/auth/password-reset-requests', {
      body: { username: 'student_003', verificationNote: 'Rate limit trigger' },
    });
    expect(req4.status).toBe(429);

    // Admin fetches pending reset requests
    const queue = await api('GET', '/api/admin/password-reset-requests?status=Pending', {
      token: admin.token,
    });
    expect(queue.status).toBe(200);
    const teacherTicket = queue.json.data.find(
      (r: { requestedUsername: string }) => r.requestedUsername === 'teacher_05',
    );
    expect(teacherTicket).toBeDefined();

    // Admin completes ticket -> returns one-time Handoff Card & revokes teacher_05's active JWT
    const done = await api('POST', `/api/admin/password-reset-requests/${teacherTicket.id}/complete`, {
      token: admin.token,
      body: { action: 'Completed', temporaryPassword: 'ResetTemp@2026!' },
    });
    expect(done.status).toBe(200);
    expect(done.json.data.revokedSessions).toBeGreaterThanOrEqual(1);
    expect(done.json.data.handoffCard.username).toBe('teacher_05');
    expect(done.json.data.handoffCard.temporaryPassword).toBe('ResetTemp@2026!');

    // Old JWT is immediately invalidated (401)
    const meOld = await api('GET', '/api/auth/me', { token: teacher.token });
    expect(meOld.status).toBe(401);
  });

  it('3. Weekly timetable endpoints return Sun–Thu dates, rooms, and teacher attendanceStatus', async () => {
    const student = await loginAs('student_001');
    const teacher = await loginAs('teacher_01');

    // Parameter tampering rejected on /api/me/timetable/week
    const tamper = await api('GET', '/api/me/timetable/week?studentId=18', { token: student.token });
    expect(tamper.status).toBe(422);

    const stuWeek = await api('GET', '/api/me/timetable/week?weekStart=2026-03-15', {
      token: student.token,
    });
    expect(stuWeek.status).toBe(200);
    expect(stuWeek.json.data.days.length).toBe(5);
    expect(stuWeek.json.data.days[0].dayName).toBe('Sunday');
    expect(stuWeek.json.data.days[0].date).toBe('2026-03-15');
    expect(stuWeek.json.data.days[4].dayName).toBe('Thursday');
    expect(stuWeek.json.data.days[4].date).toBe('2026-03-19');
    expect(stuWeek.json.data.slots.length).toBeGreaterThan(0);
    expect(stuWeek.json.data.slots[0].roomLabel).toContain('Room');

    const teaWeek = await api('GET', '/api/timetable/week?weekStart=2026-03-15', {
      token: teacher.token,
    });
    expect(teaWeek.status).toBe(200);
    expect(teaWeek.json.data.slots.length).toBeGreaterThan(0);
    expect(['Finished', 'Unlogged', 'Pending', 'Upcoming']).toContain(
      teaWeek.json.data.slots[0].attendanceStatus,
    );
  });

  it('4. HttpLLMClient formats Groq chat/completions endpoint and JSON-mode request payload', () => {
    const client = new HttpLLMClient();
    const url = client.buildEndpointUrl();
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');

    const body = client.buildRequestBody('System instructions', 'User prompt', true);
    expect(typeof body.model).toBe('string');
    expect(String(body.model).length).toBeGreaterThan(0);
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(Array.isArray(body.messages)).toBe(true);
  });
});
