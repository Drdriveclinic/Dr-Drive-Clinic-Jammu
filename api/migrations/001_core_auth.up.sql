-- 001: Studios, users, sessions, counters and audit log.
-- Compatible with MariaDB 10.6+ (Hostinger) and MySQL 8.0+.

CREATE TABLE studios (
  id           INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code         VARCHAR(16)  NOT NULL,
  name         VARCHAR(160) NOT NULL,
  city         VARCHAR(80)  NULL,
  created_at   DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_studios_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO studios (id, code, name, city) VALUES (1, 'JMU', 'The Drive Clinic — Jammu Studio', 'Jammu');

CREATE TABLE users (
  id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  studio_id           INT UNSIGNED NOT NULL,
  email               VARCHAR(190) NOT NULL,
  name                VARCHAR(160) NOT NULL,
  role                VARCHAR(64)  NOT NULL,
  is_owner            TINYINT(1)   NOT NULL DEFAULT 0,
  password_hash       VARCHAR(100) NOT NULL,
  status              VARCHAR(16)  NOT NULL DEFAULT 'ACTIVE',
  failed_attempts     INT UNSIGNED NOT NULL DEFAULT 0,
  locked_until        DATETIME(3)  NULL,
  last_login_at       DATETIME(3)  NULL,
  password_changed_at DATETIME(3)  NULL,
  created_by          INT UNSIGNED NULL,
  created_at          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at          DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_studio (studio_id),
  CONSTRAINT fk_users_studio FOREIGN KEY (studio_id) REFERENCES studios (id),
  CONSTRAINT chk_users_status CHECK (status IN ('ACTIVE','DISABLED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Session tokens are never stored: only their SHA-256 hash.
CREATE TABLE sessions (
  token_hash    CHAR(64)     NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  studio_id     INT UNSIGNED NOT NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  last_seen_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at    DATETIME(3)  NOT NULL,
  ip            VARCHAR(64)  NULL,
  user_agent    VARCHAR(255) NULL,
  PRIMARY KEY (token_hash),
  KEY idx_sessions_user (user_id),
  KEY idx_sessions_expires (expires_at),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_sessions_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Per-studio counters: change sequence (sync cursor) and document numbering.
CREATE TABLE crm_counters (
  studio_id  INT UNSIGNED    NOT NULL,
  name       VARCHAR(64)     NOT NULL,
  value      BIGINT UNSIGNED NOT NULL DEFAULT 0,
  updated_at DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (studio_id, name),
  CONSTRAINT fk_counters_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO crm_counters (studio_id, name, value) VALUES (1, 'change_seq', 0);

-- Append-only audit trail of every write, login and admin action.
CREATE TABLE crm_audit_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  studio_id   INT UNSIGNED    NULL,
  user_id     INT UNSIGNED    NULL,
  action      VARCHAR(48)     NOT NULL,
  collection  VARCHAR(48)     NULL,
  record_id   VARCHAR(80)     NULL,
  before_data LONGTEXT        NULL,
  after_data  LONGTEXT        NULL,
  meta        LONGTEXT        NULL,
  ip          VARCHAR(64)     NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_audit_record (studio_id, collection, record_id),
  KEY idx_audit_created (studio_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
