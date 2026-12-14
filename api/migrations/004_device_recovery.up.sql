-- 004: One-time device data recovery.
-- Raw uploads are kept verbatim (with SHA-256) until reconciliation is complete.
-- Each uploaded record becomes a reconciliation item; nothing is written to the
-- live tables until an administrator explicitly imports it.
CREATE TABLE crm_device_uploads (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  studio_id     INT UNSIGNED    NOT NULL,
  user_id       INT UNSIGNED    NULL,
  device_label  VARCHAR(120)    NULL,
  user_agent    VARCHAR(255)    NULL,
  raw_payload   LONGTEXT        NOT NULL,
  sha256        CHAR(64)        NOT NULL,
  record_counts LONGTEXT        NULL,
  status        VARCHAR(24)     NOT NULL DEFAULT 'PENDING_REVIEW',
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  UNIQUE KEY uq_uploads_sha (studio_id, sha256),
  CONSTRAINT fk_uploads_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE crm_reconciliation_items (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  studio_id     INT UNSIGNED    NOT NULL,
  upload_id     BIGINT UNSIGNED NOT NULL,
  collection    VARCHAR(48)     NOT NULL,
  record_id     VARCHAR(80)     NOT NULL,
  classification VARCHAR(24)    NOT NULL,
  reason        VARCHAR(255)    NULL,
  device_data   LONGTEXT        NOT NULL,
  server_data   LONGTEXT        NULL,
  match_id      VARCHAR(80)     NULL,
  status        VARCHAR(24)     NOT NULL DEFAULT 'PENDING',
  resolution    VARCHAR(32)     NULL,
  resolved_by   INT UNSIGNED    NULL,
  resolved_at   DATETIME(3)     NULL,
  created_at    DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_recon_upload (upload_id, status),
  KEY idx_recon_record (studio_id, collection, record_id),
  CONSTRAINT fk_recon_upload FOREIGN KEY (upload_id) REFERENCES crm_device_uploads (id),
  CONSTRAINT chk_recon_class CHECK (classification IN ('NEW','IDENTICAL','CONFLICT','DUPLICATE')),
  CONSTRAINT chk_recon_status CHECK (status IN ('PENDING','RESOLVED'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
