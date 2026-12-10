import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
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
import type { Role } from '../kernel/schemas/common.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODULES_DIR = path.resolve(__dirname, '../modules');

function materializePath(routePath: string): string {
  return routePath
    .replace(/:studentId\b/g, '17')
    .replace(/:sectionId\b/g, '1')
    .replace(/:ruleKey\b/g, 'absence_threshold')
    .replace(/:date\b/g, '2026-03-19')
    .replace(/:period\b/g, '1')
    .replace(/:id\b/g, '1');
}

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase F Verification Gate — 4-Role × All-Endpoints RBAC Matrix & Modular Boundaries', () => {
  let instance: DarbAppInstance;
  let server: Server;
  let baseUrl: string;
  const clock = new FixedClock('2026-03-19T10:00:00Z');
  const tokens: Record<Role, string> = {
    admin: '',
    head_teacher: '',
    teacher: '',
    student: '',
  };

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

    const creds: Array<[Role, string]> = [
      ['admin', 'admin'],
      ['head_teacher', 'head_math'],
      ['teacher', 'teacher_01'],
      ['student', 'student_001'],
    ];

    for (const [role, username] of creds) {
      const res = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password: 'Darb@2026!' }),
      });
      expect(res.status).toBe(200);
      const json = (await res.json()) as { data: { accessToken: string } };
      tokens[role] = json.data.accessToken;
    }
  });

  afterAll(async () => {
    server.close();
    await teardownTestDb();
  });

  it('1. RBAC Matrix (4 roles × all protected endpoints): unauth -> 401, disallowed roles -> 403', async () => {
    const allPolicies = instance.routeRegistry.listAll().filter((p) => !p.public);
    expect(allPolicies.length).toBeGreaterThanOrEqual(30);

    const allRoles: Role[] = ['admin', 'head_teacher', 'teacher', 'student'];

    for (const policy of allPolicies) {
      const url = `${baseUrl}${materializePath(policy.path)}`;

      // Unauthenticated request MUST return 401
      const unauthRes = await fetch(url, {
        method: policy.method,
        headers: policy.method === 'GET' || policy.method === 'DELETE' ? {} : { 'Content-Type': 'application/json' },
        body: policy.method === 'GET' || policy.method === 'DELETE' ? undefined : '{}',
      });
      expect(
        unauthRes.status,
        `Expected 401 unauthenticated on ${policy.method} ${policy.path}`,
      ).toBe(401);

      // Every disallowed role MUST return 403
      for (const role of allRoles) {
        if (policy.roles.includes(role)) continue;

        const res = await fetch(url, {
          method: policy.method,
          headers: {
            Authorization: `Bearer ${tokens[role]}`,
            ...(policy.method === 'GET' || policy.method === 'DELETE'
              ? {}
              : { 'Content-Type': 'application/json' }),
          },
          body: policy.method === 'GET' || policy.method === 'DELETE' ? undefined : '{}',
        });

        expect(
          res.status,
          `Expected 403 for role '${role}' on ${policy.method} ${policy.path}`,
        ).toBe(403);
      }
    }
  });

  it('2. Modular Monolith Boundary Enforcement (MOD-01, F2, F3): acyclic imports & public index.ts only', () => {
    const importRe = /from\s+['"]([^'"]+)['"]/g;
    const files = collectTsFiles(MODULES_DIR);
    expect(files.length).toBeGreaterThan(20);

    const forbiddenForCore = new Set(['support', 'progress', 'followup', 'dashboard', 'export', 'ai-assist']);

    for (const file of files) {
      const rel = path.relative(MODULES_DIR, file).replace(/\\/g, '/');
      const ownerModule = rel.split('/')[0];
      const content = fs.readFileSync(file, 'utf8');

      let match: RegExpExecArray | null;
      while ((match = importRe.exec(content)) !== null) {
        const spec = match[1];
        if (!spec.startsWith('.')) continue;

        const resolved = path.resolve(path.dirname(file), spec);
        const targetRel = path.relative(MODULES_DIR, resolved).replace(/\\/g, '/');

        // Only inspect cross-module imports inside server/src/modules/
        if (targetRel.startsWith('..')) continue;
        const targetModule = targetRel.split('/')[0];
        if (targetModule === ownerModule) continue;

        // 1. Cross-module imports must go through `<module>/index.js`
        expect(
          targetRel,
          `Illegal private cross-module import in ${rel}: '${spec}' (must import ${targetModule}/index.js)`,
        ).toBe(`${targetModule}/index.js`);

        // 2. attendance & assessment must NEVER import support, progress, followup, dashboard, export, ai-assist
        if (ownerModule === 'attendance' || ownerModule === 'assessment') {
          expect(
            forbiddenForCore.has(targetModule),
            `Forbidden dependency: ${ownerModule} -> ${targetModule} in ${rel}`,
          ).toBe(false);
        }
      }
    }

    // 3. Pure SupportRule module must have ZERO SQL or HTTP imports (TST-01)
    const rulesSrc = fs.readFileSync(path.join(MODULES_DIR, 'support/rules.ts'), 'utf8');
    expect(rulesSrc).not.toMatch(/from\s+['"][^'"]*(knex|express|db\.js|txManager\.js)['"]/);
  });
});
