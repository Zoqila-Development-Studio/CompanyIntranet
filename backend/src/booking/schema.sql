-- Additive Phase 2 schema. All reservation instants are UTC epoch milliseconds.
CREATE TABLE IF NOT EXISTS booking_areas (
 id VARCHAR(36) PRIMARY KEY, name VARCHAR(120) NOT NULL, site VARCHAR(120) NOT NULL,
 timezone VARCHAR(80) NOT NULL DEFAULT 'Africa/Johannesburg', active BOOLEAN NOT NULL DEFAULT TRUE,
 restricted BOOLEAN NOT NULL DEFAULT FALSE, policy JSON NOT NULL, source_id VARCHAR(160) UNIQUE
) ENGINE=InnoDB;
ALTER TABLE booking_areas ADD COLUMN IF NOT EXISTS sort_key VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE booking_areas ADD COLUMN IF NOT EXISTS admin_emails JSON NOT NULL DEFAULT '[]';
CREATE TABLE IF NOT EXISTS booking_rooms (
 id VARCHAR(36) PRIMARY KEY, area_id VARCHAR(36) NOT NULL, name VARCHAR(120) NOT NULL,
 capacity INT NOT NULL DEFAULT 0, equipment JSON NOT NULL, active BOOLEAN NOT NULL DEFAULT TRUE,
 restricted BOOLEAN NOT NULL DEFAULT FALSE, policy JSON NOT NULL, source_id VARCHAR(160) UNIQUE,
 FOREIGN KEY (area_id) REFERENCES booking_areas(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
ALTER TABLE booking_rooms ADD COLUMN IF NOT EXISTS sort_key VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE booking_rooms ADD COLUMN IF NOT EXISTS admin_emails JSON NOT NULL DEFAULT '[]';
ALTER TABLE booking_rooms ADD COLUMN IF NOT EXISTS description VARCHAR(2000) NOT NULL DEFAULT '';
ALTER TABLE booking_rooms ADD COLUMN IF NOT EXISTS custom_fields JSON NOT NULL DEFAULT '{}';
CREATE TABLE IF NOT EXISTS booking_room_fields (
 id TINYINT PRIMARY KEY, revision INT NOT NULL DEFAULT 1, definitions JSON NOT NULL,
 updated_by VARCHAR(36), updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;
INSERT IGNORE INTO booking_room_fields (id,definitions) VALUES (1,'[]');
CREATE TABLE IF NOT EXISTS booking_grants (
 id VARCHAR(36) PRIMARY KEY, scope_type ENUM('area','room') NOT NULL, scope_id VARCHAR(36) NOT NULL,
 subject_type ENUM('user','group') NOT NULL, subject_id VARCHAR(36) NOT NULL,
 permission ENUM('availability','details','book','approve','manage') NOT NULL,
 UNIQUE KEY unique_grant (scope_type, scope_id, subject_type, subject_id, permission)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_series (
 id VARCHAR(36) PRIMARY KEY, owner_id VARCHAR(36) NOT NULL, rule JSON NOT NULL, source_id VARCHAR(160) UNIQUE,
 FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_reservations (
 id VARCHAR(36) PRIMARY KEY, room_id VARCHAR(36) NOT NULL, owner_id VARCHAR(36) NOT NULL,
 series_id VARCHAR(36), start_utc_ms BIGINT NOT NULL, end_utc_ms BIGINT NOT NULL,
 title VARCHAR(200) NOT NULL, notes TEXT NOT NULL, type VARCHAR(40) NOT NULL DEFAULT 'Internal',
 private BOOLEAN NOT NULL DEFAULT FALSE, confirmed BOOLEAN NOT NULL DEFAULT TRUE,
 kind ENUM('booking','maintenance') NOT NULL DEFAULT 'booking',
 status ENUM('approved','pending','rejected','cancelled') NOT NULL DEFAULT 'approved',
 fields JSON NOT NULL, revision INT NOT NULL DEFAULT 1, source_id VARCHAR(160) UNIQUE,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 FOREIGN KEY (room_id) REFERENCES booking_rooms(id) ON DELETE RESTRICT,
 FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT,
 FOREIGN KEY (series_id) REFERENCES booking_series(id) ON DELETE RESTRICT,
 INDEX room_interval (room_id, start_utc_ms, end_utc_ms), INDEX owner_date (owner_id, start_utc_ms)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_audit (
 id VARCHAR(36) PRIMARY KEY, room_id VARCHAR(36) NOT NULL, reservation_id VARCHAR(36), actor_id VARCHAR(36) NOT NULL,
 action VARCHAR(40) NOT NULL, details JSON NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 INDEX room_history (room_id, created_at)
) ENGINE=InnoDB;
ALTER TABLE booking_reservations ADD COLUMN IF NOT EXISTS calendar_source_id VARCHAR(36) NULL;
ALTER TABLE booking_reservations ADD COLUMN IF NOT EXISTS last_reminded_ms BIGINT NOT NULL DEFAULT 0;
CREATE TABLE IF NOT EXISTS booking_approval_messages (
 id VARCHAR(36) PRIMARY KEY, reservation_id VARCHAR(36) NOT NULL, author_id VARCHAR(36) NOT NULL,
 kind ENUM('request','response') NOT NULL, body VARCHAR(2000) NOT NULL, created_ms BIGINT NOT NULL,
 FOREIGN KEY (reservation_id) REFERENCES booking_reservations(id) ON DELETE RESTRICT,
 FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE RESTRICT,
 INDEX reservation_messages (reservation_id,created_ms)
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_devices (
 id VARCHAR(36) PRIMARY KEY, room_id VARCHAR(36) NOT NULL, name VARCHAR(100) NOT NULL,
 credential_hash CHAR(64), pairing_hash CHAR(64), pairing_expires BIGINT,
 revoked BOOLEAN NOT NULL DEFAULT FALSE, last_seen BIGINT,
 FOREIGN KEY (room_id) REFERENCES booking_rooms(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_mail_outbox (
 id VARCHAR(36) PRIMARY KEY, recipient_id VARCHAR(36) NOT NULL, event VARCHAR(40) NOT NULL,
 reservation_id VARCHAR(36) NOT NULL, sent_at TIMESTAMP NULL, attempts INT NOT NULL DEFAULT 0,
 last_error VARCHAR(500), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_global_policy (
 id INT PRIMARY KEY, policy JSON NOT NULL
) ENGINE=InnoDB;
INSERT IGNORE INTO booking_global_policy (id, policy) VALUES (1, '{}');
CREATE TABLE IF NOT EXISTS booking_notice (
 id INT PRIMARY KEY, payload JSON NOT NULL, revision INT NOT NULL DEFAULT 1
) ENGINE=InnoDB;
INSERT IGNORE INTO booking_notice (id,payload) VALUES (1, '{"text":"","from":"","until":"","allowedTags":[]}');
CREATE TABLE IF NOT EXISTS booking_notice_audit (
 id VARCHAR(36) PRIMARY KEY, actor_id VARCHAR(36) NOT NULL, revision INT NOT NULL, payload JSON NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_calendar_tokens (
 id VARCHAR(36) PRIMARY KEY, owner_id VARCHAR(36) NOT NULL, credential_hash CHAR(64) NOT NULL UNIQUE,
 room_id VARCHAR(36), revoked BOOLEAN NOT NULL DEFAULT FALSE,
 FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
 FOREIGN KEY (room_id) REFERENCES booking_rooms(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_calendar_settings (
 id INT PRIMARY KEY, payload JSON NOT NULL, revision INT NOT NULL DEFAULT 1
) ENGINE=InnoDB;
INSERT IGNORE INTO booking_calendar_settings(id,payload) VALUES (1,'{}');
CREATE TABLE IF NOT EXISTS booking_calendar_settings_audit (
 id VARCHAR(36) PRIMARY KEY, actor_id VARCHAR(36) NOT NULL, revision INT NOT NULL, payload JSON NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_registrations (
 id VARCHAR(36) PRIMARY KEY, reservation_id VARCHAR(36) NOT NULL, user_id VARCHAR(36) NOT NULL, registered_by VARCHAR(36) NOT NULL,
 created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 UNIQUE KEY single_registration (reservation_id,user_id),
 FOREIGN KEY (reservation_id) REFERENCES booking_reservations(id) ON DELETE RESTRICT,
 FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_ical_sources (
 id VARCHAR(36) PRIMARY KEY, room_id VARCHAR(36) NOT NULL, uid VARCHAR(255) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NOT NULL,
 sequence INT NOT NULL, digest CHAR(64) NOT NULL, series_id VARCHAR(36), calendar LONGTEXT NOT NULL,
 UNIQUE KEY room_uid (room_id,uid), FOREIGN KEY (room_id) REFERENCES booking_rooms(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
CREATE TABLE IF NOT EXISTS booking_ical_occurrences (
 source_id VARCHAR(36) NOT NULL, recurrence_key VARCHAR(80) NOT NULL, reservation_id VARCHAR(36) NOT NULL,
 native_revision INT NOT NULL DEFAULT 1,
 PRIMARY KEY (source_id,recurrence_key), FOREIGN KEY (source_id) REFERENCES booking_ical_sources(id) ON DELETE RESTRICT,
 FOREIGN KEY (reservation_id) REFERENCES booking_reservations(id) ON DELETE RESTRICT
) ENGINE=InnoDB;
