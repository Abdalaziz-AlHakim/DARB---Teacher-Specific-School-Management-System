import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // 1. Assessments: start_date, due_date, and strict max_score CHECK (1..100 integer)
  await knex.raw(`
    ALTER TABLE assessments
      ADD COLUMN start_date DATE NULL AFTER assessment_date,
      ADD COLUMN due_date DATE NULL AFTER start_date;
  `);

  await knex.raw(`
    UPDATE assessments
      SET start_date = assessment_date,
          due_date = DATE_ADD(assessment_date, INTERVAL 7 DAY)
      WHERE start_date IS NULL OR due_date IS NULL;
  `);

  await knex.raw(`
    UPDATE assessments
      SET max_score = LEAST(100, GREATEST(1, ROUND(max_score)))
      WHERE max_score < 1 OR max_score > 100 OR max_score <> FLOOR(max_score);
  `);

  await knex.raw(`
    ALTER TABLE assessments
      MODIFY COLUMN start_date DATE NOT NULL,
      MODIFY COLUMN due_date DATE NOT NULL,
      ADD CONSTRAINT chk_assessments_max_score_range CHECK (max_score >= 1 AND max_score <= 100 AND max_score = FLOOR(max_score)),
      ADD CONSTRAINT chk_assessments_due_after_start CHECK (due_date >= start_date);
  `);

  // 2. Users: retired status & permanently_disabled for single-admin succession
  await knex.raw(`
    ALTER TABLE users
      MODIFY COLUMN status ENUM('active', 'disabled', 'retired') NOT NULL DEFAULT 'active',
      ADD COLUMN permanently_disabled BOOLEAN NOT NULL DEFAULT FALSE AFTER status;
  `);

  // 3. User Security Questions (2-question verification: 1 MCQ + 1 True/False)
  await knex.raw(`
    CREATE TABLE user_security_questions (
      user_id BIGINT UNSIGNED NOT NULL,
      mcq_question VARCHAR(255) NOT NULL,
      mcq_options JSON NOT NULL,
      mcq_answer_hash VARCHAR(255) NOT NULL,
      tf_question VARCHAR(255) NOT NULL,
      tf_answer_hash VARCHAR(255) NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id),
      CONSTRAINT fk_user_sec_q_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 4. Password Reset Requests: unique request_code + verification_status + verified_at
  await knex.raw(`
    ALTER TABLE password_reset_requests
      ADD COLUMN request_code VARCHAR(32) NULL AFTER id,
      ADD COLUMN verification_status ENUM('unverified', 'verified') NOT NULL DEFAULT 'unverified' AFTER status,
      ADD COLUMN verified_at DATETIME NULL AFTER verification_status,
      ADD UNIQUE KEY uq_pwd_reset_request_code (request_code);
  `);

  // 5. Password Reset Verification Attempts (rate-limit max 3 failed attempts / 30 min)
  await knex.raw(`
    CREATE TABLE password_reset_attempts (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      username VARCHAR(64) NOT NULL,
      ip_address VARCHAR(45) NOT NULL,
      succeeded BOOLEAN NOT NULL DEFAULT FALSE,
      attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_pwd_reset_att_user_ip_time (username, ip_address, attempted_at),
      KEY idx_pwd_reset_att_ip_time (ip_address, attempted_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('password_reset_attempts');

  if (await knex.schema.hasColumn('password_reset_requests', 'request_code')) {
    await knex.raw(`
      ALTER TABLE password_reset_requests
        DROP INDEX uq_pwd_reset_request_code,
        DROP COLUMN verified_at,
        DROP COLUMN verification_status,
        DROP COLUMN request_code;
    `);
  }

  await knex.schema.dropTableIfExists('user_security_questions');

  await knex.raw(`UPDATE users SET status = 'disabled' WHERE status = 'retired';`);
  if (await knex.schema.hasColumn('users', 'permanently_disabled')) {
    await knex.raw(`
      ALTER TABLE users
        DROP COLUMN permanently_disabled,
        MODIFY COLUMN status ENUM('active', 'disabled') NOT NULL DEFAULT 'active';
    `);
  }

  if (await knex.schema.hasColumn('assessments', 'start_date')) {
    await knex.raw(`
      ALTER TABLE assessments
        DROP CHECK chk_assessments_due_after_start,
        DROP CHECK chk_assessments_max_score_range,
        DROP COLUMN due_date,
        DROP COLUMN start_date;
    `);
  }
}
