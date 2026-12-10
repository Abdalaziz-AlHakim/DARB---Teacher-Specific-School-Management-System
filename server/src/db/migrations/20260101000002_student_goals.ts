import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE student_profiles
      ADD COLUMN target_attendance_pct DECIMAL(5,2) NOT NULL DEFAULT 90.00,
      ADD COLUMN target_grade_pct DECIMAL(5,2) NOT NULL DEFAULT 80.00,
      ADD COLUMN last_seen_at DATETIME NULL,
      ADD CONSTRAINT chk_student_target_attendance CHECK (target_attendance_pct BETWEEN 50 AND 100),
      ADD CONSTRAINT chk_student_target_grade CHECK (target_grade_pct BETWEEN 50 AND 100);
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.raw(`
    ALTER TABLE student_profiles
      DROP CHECK chk_student_target_attendance,
      DROP CHECK chk_student_target_grade,
      DROP COLUMN target_attendance_pct,
      DROP COLUMN target_grade_pct,
      DROP COLUMN last_seen_at;
  `);
}
