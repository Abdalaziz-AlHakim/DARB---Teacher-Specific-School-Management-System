import { getDb, closeDb } from '../kernel/db.js';
import { createApp } from '../app.js';

const TABLES = [
  'users',
  'departments',
  'staff_profiles',
  'student_profiles',
  'subjects',
  'class_sections',
  'timetable_slots',
  'enrollments',
  'attendance_sessions',
  'attendance_records',
  'assessments',
  'scores',
  'support_rule_settings',
  'flag_dismissals',
  'follow_up_cases',
  'sessions',
  'login_attempts',
  'audit_logs',
];

async function snapshotChecksums(): Promise<Record<string, { count: number; checksum: string | null }>> {
  const db = getDb();
  const result: Record<string, { count: number; checksum: string | null }> = {};
  for (const t of TABLES) {
    const [{ cnt }] = await db(t).count('* as cnt');
    const [chkRows] = await db.raw(`CHECKSUM TABLE ${t}`);
    const checksum = Array.isArray(chkRows) && chkRows[0] ? String(chkRows[0].Checksum) : null;
    result[t] = { count: Number(cnt), checksum };
  }
  return result;
}

async function main(): Promise<void> {
  const mode = process.argv[2] ?? 'snapshot';
  if (mode === 'snapshot') {
    const snap = await snapshotChecksums();
    console.log(JSON.stringify(snap, null, 2));
    await closeDb();
    return;
  }

  if (mode === 'health') {
    const app = createApp();
    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Invalid server address');
      const res = await fetch(`http://127.0.0.1:${addr.port}/api/health`);
      const body = await res.json();
      console.log('GET /api/health ->', res.status, JSON.stringify(body));
      if (res.status !== 200 || body?.data?.status !== 'ok') {
        process.exitCode = 1;
      }
    } finally {
      server.close();
      await closeDb();
    }
  }
}

main().catch(async (err) => {
  console.error(err);
  await closeDb();
  process.exit(1);
});
