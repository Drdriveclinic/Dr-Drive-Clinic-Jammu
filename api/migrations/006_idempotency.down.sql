ALTER TABLE crm_device_uploads DROP KEY idx_uploads_content, DROP COLUMN content_sha256;
DROP TABLE IF EXISTS crm_document_numbers;
DROP TABLE IF EXISTS crm_idempotency_keys;
