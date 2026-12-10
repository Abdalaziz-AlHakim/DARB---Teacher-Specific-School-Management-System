import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // 1. USERS
  await knex.raw(`
    CREATE TABLE users (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      username VARCHAR(64) NOT NULL,
      display_name VARCHAR(120) NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      role ENUM('admin', 'head_teacher', 'teacher', 'student') NOT NULL,
      status ENUM('active', 'disabled') NOT NULL DEFAULT 'active',
      must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_users_username (username),
      KEY idx_users_role_status (role, status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 2. DEPARTMENTS
  await knex.raw(`
    CREATE TABLE departments (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      name VARCHAR(120) NOT NULL,
      head_user_id BIGINT UNSIGNED NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_departments_name (name),
      CONSTRAINT fk_departments_head_user
        FOREIGN KEY (head_user_id) REFERENCES users (id)
        ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 3. STAFF_PROFILES
  await knex.raw(`
    CREATE TABLE staff_profiles (
      user_id BIGINT UNSIGNED NOT NULL,
      department_id BIGINT UNSIGNED NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id),
      KEY idx_staff_profiles_dept (department_id),
      CONSTRAINT fk_staff_profiles_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE,
      CONSTRAINT fk_staff_profiles_department
        FOREIGN KEY (department_id) REFERENCES departments (id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 4. STUDENT_PROFILES
  await knex.raw(`
    CREATE TABLE student_profiles (
      user_id BIGINT UNSIGNED NOT NULL,
      student_code VARCHAR(32) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id),
      UNIQUE KEY uq_student_profiles_code (student_code),
      CONSTRAINT fk_student_profiles_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 5. SUBJECTS
  await knex.raw(`
    CREATE TABLE subjects (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      department_id BIGINT UNSIGNED NOT NULL,
      name VARCHAR(120) NOT NULL,
      code VARCHAR(32) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_subjects_code (code),
      UNIQUE KEY uq_subjects_dept_name (department_id, name),
      CONSTRAINT fk_subjects_department
        FOREIGN KEY (department_id) REFERENCES departments (id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 6. CLASS_SECTIONS (CHECK capacity BETWEEN 1 AND 30)
  await knex.raw(`
    CREATE TABLE class_sections (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      subject_id BIGINT UNSIGNED NOT NULL,
      teacher_id BIGINT UNSIGNED NOT NULL,
      label VARCHAR(64) NOT NULL,
      capacity INT NOT NULL DEFAULT 30,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_class_sections_subject_label (subject_id, label),
      KEY idx_class_sections_teacher (teacher_id),
      CONSTRAINT chk_class_sections_capacity CHECK (capacity BETWEEN 1 AND 30),
      CONSTRAINT fk_class_sections_subject
        FOREIGN KEY (subject_id) REFERENCES subjects (id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_class_sections_teacher
        FOREIGN KEY (teacher_id) REFERENCES staff_profiles (user_id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 7. TIMETABLE_SLOTS (Sun=0..Thu=4, period 1..8, section & teacher clash UKs)
  await knex.raw(`
    CREATE TABLE timetable_slots (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      section_id BIGINT UNSIGNED NOT NULL,
      teacher_id BIGINT UNSIGNED NOT NULL,
      weekday TINYINT UNSIGNED NOT NULL,
      period_no TINYINT UNSIGNED NOT NULL,
      PRIMARY KEY (id),
      UNIQUE KEY uq_timetable_section_slot (section_id, weekday, period_no),
      UNIQUE KEY uq_timetable_teacher_slot (teacher_id, weekday, period_no),
      CONSTRAINT chk_timetable_weekday CHECK (weekday BETWEEN 0 AND 4),
      CONSTRAINT chk_timetable_period CHECK (period_no BETWEEN 1 AND 8),
      CONSTRAINT fk_timetable_section
        FOREIGN KEY (section_id) REFERENCES class_sections (id)
        ON DELETE CASCADE,
      CONSTRAINT fk_timetable_teacher
        FOREIGN KEY (teacher_id) REFERENCES staff_profiles (user_id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 8. ENROLLMENTS
  await knex.raw(`
    CREATE TABLE enrollments (
      section_id BIGINT UNSIGNED NOT NULL,
      student_id BIGINT UNSIGNED NOT NULL,
      start_date DATE NOT NULL,
      end_date DATE NULL,
      PRIMARY KEY (section_id, student_id),
      KEY idx_enrollments_student (student_id, section_id),
      CONSTRAINT fk_enrollments_section
        FOREIGN KEY (section_id) REFERENCES class_sections (id)
        ON DELETE CASCADE,
      CONSTRAINT fk_enrollments_student
        FOREIGN KEY (student_id) REFERENCES student_profiles (user_id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 9. ATTENDANCE_SESSIONS
  await knex.raw(`
    CREATE TABLE attendance_sessions (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      section_id BIGINT UNSIGNED NOT NULL,
      session_date DATE NOT NULL,
      period_no TINYINT UNSIGNED NOT NULL,
      version INT UNSIGNED NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_attendance_session (section_id, session_date, period_no),
      KEY idx_attendance_sessions_date (session_date, section_id),
      CONSTRAINT chk_attendance_session_period CHECK (period_no BETWEEN 1 AND 8),
      CONSTRAINT fk_attendance_sessions_section
        FOREIGN KEY (section_id) REFERENCES class_sections (id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 10. ATTENDANCE_RECORDS (Composite FK to ENROLLMENTS)
  await knex.raw(`
    CREATE TABLE attendance_records (
      session_id BIGINT UNSIGNED NOT NULL,
      student_id BIGINT UNSIGNED NOT NULL,
      section_id BIGINT UNSIGNED NOT NULL,
      status ENUM('Present', 'Absent', 'Late', 'Excused') NOT NULL,
      updated_by BIGINT UNSIGNED NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (session_id, student_id),
      KEY idx_attendance_records_student (student_id, section_id, status),
      CONSTRAINT fk_attendance_records_session
        FOREIGN KEY (session_id) REFERENCES attendance_sessions (id)
        ON DELETE CASCADE,
      CONSTRAINT fk_attendance_records_enrollment
        FOREIGN KEY (section_id, student_id) REFERENCES enrollments (section_id, student_id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_attendance_records_updated_by
        FOREIGN KEY (updated_by) REFERENCES users (id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 11. ASSESSMENTS (CHECK max_score > 0)
  await knex.raw(`
    CREATE TABLE assessments (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      section_id BIGINT UNSIGNED NOT NULL,
      title VARCHAR(160) NOT NULL,
      assessment_date DATE NOT NULL,
      max_score DECIMAL(6,2) NOT NULL,
      published_at DATETIME NULL,
      version INT UNSIGNED NOT NULL DEFAULT 1,
      created_by BIGINT UNSIGNED NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_assessments_section_pub (section_id, published_at, assessment_date),
      CONSTRAINT chk_assessments_max_score CHECK (max_score > 0),
      CONSTRAINT fk_assessments_section
        FOREIGN KEY (section_id) REFERENCES class_sections (id)
        ON DELETE CASCADE,
      CONSTRAINT fk_assessments_created_by
        FOREIGN KEY (created_by) REFERENCES users (id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 12. SCORES (CHECK value >= 0, Composite FK to ENROLLMENTS)
  await knex.raw(`
    CREATE TABLE scores (
      assessment_id BIGINT UNSIGNED NOT NULL,
      student_id BIGINT UNSIGNED NOT NULL,
      section_id BIGINT UNSIGNED NOT NULL,
      value DECIMAL(6,2) NOT NULL,
      updated_by BIGINT UNSIGNED NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (assessment_id, student_id),
      KEY idx_scores_student (student_id, section_id),
      CONSTRAINT chk_scores_value CHECK (value >= 0),
      CONSTRAINT fk_scores_assessment
        FOREIGN KEY (assessment_id) REFERENCES assessments (id)
        ON DELETE CASCADE,
      CONSTRAINT fk_scores_enrollment
        FOREIGN KEY (section_id, student_id) REFERENCES enrollments (section_id, student_id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_scores_updated_by
        FOREIGN KEY (updated_by) REFERENCES users (id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 13. SUPPORT_RULE_SETTINGS (Generated dept_scope_id handles NULL unique key in MySQL)
  await knex.raw(`
    CREATE TABLE support_rule_settings (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      rule_key VARCHAR(64) NOT NULL,
      department_id BIGINT UNSIGNED NULL,
      dept_scope_id BIGINT UNSIGNED GENERATED ALWAYS AS (IFNULL(department_id, 0)) STORED,
      enabled BOOLEAN NOT NULL DEFAULT TRUE,
      params JSON NOT NULL,
      updated_by BIGINT UNSIGNED NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_support_rule_scope (rule_key, dept_scope_id),
      CONSTRAINT fk_support_rule_department
        FOREIGN KEY (department_id) REFERENCES departments (id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_support_rule_updated_by
        FOREIGN KEY (updated_by) REFERENCES users (id)
        ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 14. FLAG_DISMISSALS
  await knex.raw(`
    CREATE TABLE flag_dismissals (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      student_id BIGINT UNSIGNED NOT NULL,
      section_id BIGINT UNSIGNED NOT NULL,
      rule_key VARCHAR(64) NOT NULL,
      observed_at_dismissal DECIMAL(8,2) NOT NULL,
      suppress_until DATE NULL,
      reason VARCHAR(500) NOT NULL,
      dismissed_by BIGINT UNSIGNED NOT NULL,
      dismissed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      revoked_at DATETIME NULL,
      revoked_by BIGINT UNSIGNED NULL,
      PRIMARY KEY (id),
      KEY idx_flag_dismissals_lookup (student_id, section_id, rule_key, revoked_at),
      CONSTRAINT fk_flag_dismissals_student
        FOREIGN KEY (student_id) REFERENCES student_profiles (user_id)
        ON DELETE CASCADE,
      CONSTRAINT fk_flag_dismissals_section
        FOREIGN KEY (section_id) REFERENCES class_sections (id)
        ON DELETE CASCADE,
      CONSTRAINT fk_flag_dismissals_by
        FOREIGN KEY (dismissed_by) REFERENCES users (id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_flag_dismissals_revoked_by
        FOREIGN KEY (revoked_by) REFERENCES users (id)
        ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 15. FOLLOW_UP_CASES (active_case_key UK + CHECK non-blank resolution_note on Closed/Cancelled)
  await knex.raw(`
    CREATE TABLE follow_up_cases (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      student_id BIGINT UNSIGNED NOT NULL,
      section_id BIGINT UNSIGNED NOT NULL,
      source ENUM('flag', 'manual') NOT NULL DEFAULT 'flag',
      rule_key VARCHAR(64) NULL,
      owner_id BIGINT UNSIGNED NOT NULL,
      reason VARCHAR(500) NOT NULL,
      status ENUM('Open', 'InProgress', 'Closed', 'Cancelled') NOT NULL DEFAULT 'Open',
      next_action VARCHAR(500) NULL,
      next_action_due DATE NULL,
      resolution_note TEXT NULL,
      version INT UNSIGNED NOT NULL DEFAULT 1,
      active_case_key VARCHAR(120) GENERATED ALWAYS AS (
        IF(status IN ('Open', 'InProgress'), CONCAT(student_id, ':', section_id, ':', IFNULL(rule_key, 'manual')), NULL)
      ) STORED,
      created_by BIGINT UNSIGNED NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_active_follow_up_case (active_case_key),
      KEY idx_follow_up_owner_status (owner_id, status, next_action_due),
      KEY idx_follow_up_section_status (section_id, status),
      CONSTRAINT chk_follow_up_resolution_note CHECK (
        status NOT IN ('Closed', 'Cancelled')
        OR (resolution_note IS NOT NULL AND CHAR_LENGTH(TRIM(resolution_note)) > 0)
      ),
      CONSTRAINT fk_follow_up_student
        FOREIGN KEY (student_id) REFERENCES student_profiles (user_id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_follow_up_section
        FOREIGN KEY (section_id) REFERENCES class_sections (id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_follow_up_owner
        FOREIGN KEY (owner_id) REFERENCES staff_profiles (user_id)
        ON DELETE RESTRICT,
      CONSTRAINT fk_follow_up_created_by
        FOREIGN KEY (created_by) REFERENCES users (id)
        ON DELETE RESTRICT
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 16. SESSIONS
  await knex.raw(`
    CREATE TABLE sessions (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NOT NULL,
      refresh_hash CHAR(64) NOT NULL,
      expires_at DATETIME NOT NULL,
      revoked_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      UNIQUE KEY uq_sessions_refresh_hash (refresh_hash),
      KEY idx_sessions_user_active (user_id, revoked_at, expires_at),
      CONSTRAINT fk_sessions_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 17. LOGIN_ATTEMPTS
  await knex.raw(`
    CREATE TABLE login_attempts (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      username VARCHAR(64) NOT NULL,
      ip_address VARCHAR(45) NOT NULL,
      succeeded BOOLEAN NOT NULL DEFAULT FALSE,
      attempted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_login_attempts_window (username, ip_address, attempted_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);

  // 18. AUDIT_LOGS
  await knex.raw(`
    CREATE TABLE audit_logs (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      actor_id BIGINT UNSIGNED NULL,
      action VARCHAR(80) NOT NULL,
      entity_type VARCHAR(64) NOT NULL,
      entity_id BIGINT UNSIGNED NULL,
      old_value JSON NULL,
      new_value JSON NULL,
      reason VARCHAR(500) NULL,
      occurred_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      request_id VARCHAR(64) NOT NULL,
      PRIMARY KEY (id),
      KEY idx_audit_logs_occurred (occurred_at),
      KEY idx_audit_logs_actor (actor_id, occurred_at),
      KEY idx_audit_logs_entity (entity_type, entity_id, occurred_at),
      CONSTRAINT fk_audit_logs_actor
        FOREIGN KEY (actor_id) REFERENCES users (id)
        ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
}

export async function down(knex: Knex): Promise<void> {
  const tables = [
    'audit_logs',
    'login_attempts',
    'sessions',
    'follow_up_cases',
    'flag_dismissals',
    'support_rule_settings',
    'scores',
    'assessments',
    'attendance_records',
    'attendance_sessions',
    'enrollments',
    'timetable_slots',
    'class_sections',
    'subjects',
    'student_profiles',
    'staff_profiles',
    'departments',
    'users',
  ];

  for (const table of tables) {
    await knex.schema.dropTableIfExists(table);
  }
}
