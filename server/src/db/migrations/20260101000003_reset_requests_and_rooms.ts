import type { Knex } from 'knex';

export async function up(knex: Knex): Promise<void> {
  // 1. Add room_label to class_sections
  await knex.raw(`
    ALTER TABLE class_sections
      ADD COLUMN room_label VARCHAR(64) NULL AFTER capacity;
  `);

  await knex.raw(`
    UPDATE class_sections
      SET room_label = CONCAT('Room ', 100 + id)
      WHERE room_label IS NULL;
  `);

  // 2. Create password_reset_requests table
  await knex.raw(`
    CREATE TABLE password_reset_requests (
      id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
      user_id BIGINT UNSIGNED NULL,
      requested_username VARCHAR(64) NOT NULL,
      contact_note VARCHAR(500) NOT NULL,
      status ENUM('Pending', 'Completed', 'Rejected') NOT NULL DEFAULT 'Pending',
      ip_address VARCHAR(45) NOT NULL,
      resolved_by BIGINT UNSIGNED NULL,
      resolved_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_pwd_reset_status_created (status, created_at),
      KEY idx_pwd_reset_ip_created (ip_address, created_at),
      CONSTRAINT fk_pwd_reset_user
        FOREIGN KEY (user_id) REFERENCES users (id)
        ON DELETE SET NULL,
      CONSTRAINT fk_pwd_reset_resolved_by
        FOREIGN KEY (resolved_by) REFERENCES users (id)
        ON DELETE SET NULL
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
  `);
}

export async function down(knex: Knex): Promise<void> {
  await knex.schema.dropTableIfExists('password_reset_requests');
  await knex.raw(`
    ALTER TABLE class_sections
      DROP COLUMN room_label;
  `);
}
