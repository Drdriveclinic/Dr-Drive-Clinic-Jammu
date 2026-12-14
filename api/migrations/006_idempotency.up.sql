-- 006: Idempotency keys and the register of centrally issued document numbers.
-- Additive only. Compatible with MariaDB 10.6+ (Hostinger) and MySQL 8.0+.

-- A request that carries an Idempotency-Key is executed at most once.
-- The key is claimed inside the same transaction as the business write,
-- so either both commit or neither does. A retry with the same key gets the
-- stored response back instead of writing again.
CREATE TABLE crm_idempotency_keys (
  studio_id     INT UNSIGNED NOT NULL,
  idem_key      VARCHAR(120) NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  endpoint      VARCHAR(40)  NOT NULL,
  request_hash  CHAR(64)     NOT NULL,
  response      LONGTEXT     NULL,
  created_at    DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (studio_id, idem_key),
  KEY idx_idem_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Every number issued by POST /numbers/:kind. A number is bound to the first
-- record saved with it; any other record using the same number is rejected.
-- Historical (device-generated) numbers are not in this table and are not
-- affected, so recovered old records can never be blocked by it.
CREATE TABLE crm_document_numbers (
  studio_id     INT UNSIGNED NOT NULL,
  number        VARCHAR(64)  NOT NULL,
  kind          VARCHAR(20)  NOT NULL,
  collection    VARCHAR(32)  NOT NULL,
  record_id     VARCHAR(64)  NULL,
  allocated_by  INT UNSIGNED NULL,
  allocated_at  DATETIME(3)  NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  bound_at      DATETIME(3)  NULL,
  PRIMARY KEY (studio_id, number),
  KEY idx_docnum_record (studio_id, collection, record_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Fingerprint of the device's own storage (without the capture metadata), so a
-- device can later prove "my current data is exactly what was uploaded" before
-- its old copy may be removed.
ALTER TABLE crm_device_uploads
  ADD COLUMN content_sha256 CHAR(64) NULL AFTER sha256,
  ADD KEY idx_uploads_content (studio_id, content_sha256);
