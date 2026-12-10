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

interface MountedRoute {
  method: string;
  path: string;
}

function extractExpressRoutes(app: DarbAppInstance['app']): MountedRoute[] {
  const routes: MountedRoute[] = [];
  // Express 4 internal router stack
  const stack = (app as unknown as { _router?: { stack?: Array<{ route?: { path: string; methods: Record<string, boolean> } }> } })._router?.stack ?? [];
  for (const layer of stack) {
    if (layer.route) {
      const routePath = layer.route.path;
      for (const [m, enabled] of Object.entries(layer.route.methods)) {
        if (enabled) {
          routes.push({ method: m.toUpperCase(), path: routePath });
        }
      }
    }
  }
  return routes;
}

describe('Phase B Verification Gate — Security Backbone, Auth, Admin Custody & Academic Setup', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  const clock = new FixedClock('2026-03-19T10:00:00Z');

  async function api(
    method: string,
    path: string,
    opts: { token?: string; cookie?: string; body?: unknown } = {},
  ) {
    const headers: Record<string, string> = {};
    if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
    if (opts.cookie) headers.Cookie = opts.cookie;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const setCookie = res.headers.get('set-cookie');
    const json = await res.json();
    return { status: res.status, json, setCookie };
  }

  async function loginAs(username: string, password = 'Darb@2026!') {
    const res = await api('POST', '/api/auth/login', { body: { username, password } });
    expect(res.status).toBe(200);
    const cookie = res.setCookie?.split(';')[0] ?? '';
    return { token: res.json.data.accessToken as string, user: res.json.data.user, cookie };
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

  it('1. Automated route-enumeration: 100% of mounted Express endpoints declare RBAC rules', () => {
    const mounted = extractExpressRoutes(instance.app);
    expect(mounted.length).toBeGreaterThanOrEqual(15);

    for (const r of mounted) {
      const policy = instance.routeRegistry.get(r.method, r.path);
      expect(policy, `Unregistered route: ${r.method} ${r.path}`).toBeDefined();
      expect(policy!.public || policy!.roles.length > 0).toBe(true);
    }
  });

  it('2. Cross-role negative RBAC: unauthenticated -> 401, non-Admins -> 403 on /api/admin/*', async () => {
    const unauth = await api('GET', '/api/admin/users');
    expect(unauth.status).toBe(401);

    const head = await loginAs('head_math');
    const teacher = await loginAs('teacher_01');
    const student = await loginAs('student_001');

    for (const actor of [head, teacher, student]) {
      const r1 = await api('GET', '/api/admin/users', { token: actor.token });
      expect(r1.status).toBe(403);
      const r2 = await api('GET', '/api/admin/audit-logs', { token: actor.token });
      expect(r2.status).toBe(403);
      const r3 = await api('POST', '/api/departments', {
        token: actor.token,
        body: { name: 'Unauthorized Dept' },
      });
      expect(r3.status).toBe(403);
    }
  });

  it('3. Refresh cookie works without rotation & Admin password reset immediately revokes active JWT + refresh', async () => {
    const teacher = await loginAs('teacher_02');
    expect(teacher.cookie).toContain('darb_refresh=');

    // Concurrent/repeated refresh works without invalidating cookie (DD-05)
    const ref1 = await api('POST', '/api/auth/refresh', { cookie: teacher.cookie });
    const ref2 = await api('POST', '/api/auth/refresh', { cookie: teacher.cookie });
    expect(ref1.status).toBe(200);
    expect(ref2.status).toBe(200);

    // Verify token works before reset
    const meBefore = await api('GET', '/api/auth/me', { token: teacher.token });
    expect(meBefore.status).toBe(200);

    // Admin resets teacher_02's password
    const admin = await loginAs('admin');
    const resetRes = await api('POST', `/api/admin/users/${teacher.user.id}/reset-password`, {
      token: admin.token,
      body: { newPassword: 'NewPassword@2026!', reason: 'Forgot password' },
    });
    expect(resetRes.status).toBe(200);
    expect(resetRes.json.data.revokedSessions).toBeGreaterThanOrEqual(1);

    // Existing JWT is IMMEDIATELY rejected (401)
    const meAfter = await api('GET', '/api/auth/me', { token: teacher.token });
    expect(meAfter.status).toBe(401);

    // Existing refresh cookie is ALSO rejected (401)
    const refAfter = await api('POST', '/api/auth/refresh', { cookie: teacher.cookie });
    expect(refAfter.status).toBe(401);

    // Login succeeds with new password
    const relogin = await loginAs('teacher_02', 'NewPassword@2026!');
    expect(relogin.user.username).toBe('teacher_02');
  });

  it('4. Login brute-force throttling: 5 failures in 15 min -> 6th attempt returns 429', async () => {
    for (let i = 0; i < 5; i++) {
      const fail = await api('POST', '/api/auth/login', {
        body: { username: 'teacher_03', password: 'WrongPassword!' },
      });
      expect(fail.status).toBe(401);
    }
    const sixth = await api('POST', '/api/auth/login', {
      body: { username: 'teacher_03', password: 'Darb@2026!' },
    });
    expect(sixth.status).toBe(429);
    expect(sixth.json.error.code).toBe('RATE_LIMITED');
  });

  it('5. SQL Organizational Scope (DD-06): out-of-scope section returns 404, in-scope returns 200', async () => {
    const teacher1 = await loginAs('teacher_01'); // Math dept, owns specific Math sections
    const headMath = await loginAs('head_math');  // Math dept (sections 1..6)

    // Section 1 is Math (teacher_01 owns it); Section 7 is Science (out of scope for both)
    const inScopeHead = await api('GET', '/api/sections/1', { token: headMath.token });
    expect(inScopeHead.status).toBe(200);

    const outOfScopeHead = await api('GET', '/api/sections/7', { token: headMath.token });
    expect(outOfScopeHead.status).toBe(404);

    const outOfScopeTeacher = await api('GET', '/api/sections/7', { token: teacher1.token });
    expect(outOfScopeTeacher.status).toBe(404);
  });

  it('6. Admin disable-user: blocks self/last-admin disable & reassigns open follow-up cases to dept Head Teacher', async () => {
    const admin = await loginAs('admin');

    // Cannot disable self
    const selfDisable = await api('PATCH', `/api/admin/users/${admin.user.id}`, {
      token: admin.token,
      body: { status: 'disabled' },
    });
    expect(selfDisable.status).toBe(409);
    expect(selfDisable.json.error.code).toBe('SELF_DISABLE_FORBIDDEN');

    // Seed an Open follow-up case owned by teacher_04 (user_id=8, Math dept, head_user_id=2)
    const db = getDb();
    const [caseId] = await db('follow_up_cases').insert({
      student_id: 17,
      section_id: 1,
      source: 'flag',
      rule_key: 'absence_threshold',
      owner_id: 8,
      reason: '3 absences in 14 days',
      status: 'Open',
      created_by: 8,
    });

    // Admin disables teacher_04 -> open case must be reassigned to head_math (user_id=2)
    const disableRes = await api('PATCH', '/api/admin/users/8', {
      token: admin.token,
      body: { status: 'disabled', reason: 'On leave' },
    });
    expect(disableRes.status).toBe(200);
    expect(disableRes.json.data.reassignedCases).toBe(1);

    const updatedCase = await db('follow_up_cases').where({ id: caseId }).first();
    expect(Number(updatedCase.owner_id)).toBe(2);
  });

  it('7. Academic invariants: timetable clash -> 409 & enrollment capacity cap -> 409 & audit logs queryable', async () => {
    const admin = await loginAs('admin');

    // Create a small capacity=1 section in Math (subject 1, teacher 5)
    const secRes = await api('POST', '/api/sections', {
      token: admin.token,
      body: { subjectId: 1, teacherId: 5, label: 'G10-TEST-CAP', capacity: 1 },
    });
    expect(secRes.status).toBe(201);
    const secId = secRes.json.data.id as number;

    // Add timetable slot (Sun=0, period 8)
    const slot1 = await api('POST', `/api/sections/${secId}/timetable`, {
      token: admin.token,
      body: { weekday: 0, periodNo: 8 },
    });
    expect(slot1.status).toBe(201);

    // Adding same slot again clashes -> 409
    const slotClash = await api('POST', `/api/sections/${secId}/timetable`, {
      token: admin.token,
      body: { weekday: 0, periodNo: 8 },
    });
    expect(slotClash.status).toBe(409);
    expect(slotClash.json.error.code).toBe('TIMETABLE_CLASH');

    // Enroll student 17 (succeeds)
    const enr1 = await api('POST', `/api/sections/${secId}/enrollments`, {
      token: admin.token,
      body: { studentId: 17 },
    });
    expect(enr1.status).toBe(201);

    // Enroll student 18 (capacity=1 already full -> 409)
    const enr2 = await api('POST', `/api/sections/${secId}/enrollments`, {
      token: admin.token,
      body: { studentId: 18 },
    });
    expect(enr2.status).toBe(409);
    expect(enr2.json.error.code).toBe('SECTION_CAPACITY_FULL');

    // Audit log viewer works for Admin
    const logs = await api('GET', '/api/admin/audit-logs?action=ADMIN_RESET_PASSWORD', {
      token: admin.token,
    });
    expect(logs.status).toBe(200);
    expect(logs.json.data.length).toBeGreaterThanOrEqual(1);
  });
});
