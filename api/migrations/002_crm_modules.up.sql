-- 002: One table per CRM module.
-- Every row: owned by a studio (studio_id), stable client id, optimistic-lock version,
-- change_seq (monotonic per studio, drives cross-device sync), full record JSON in `data`,
-- soft delete (deleted_at) so deletions propagate to every device and stay auditable.

-- Leads pipeline
CREATE TABLE crm_leads (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  ref VARCHAR(64) NULL,
  customer_name VARCHAR(160) NULL,
  phone_norm VARCHAR(15) NULL,
  stage VARCHAR(32) NULL,
  source VARCHAR(40) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_leads_seq (studio_id, change_seq),
  KEY idx_leads_phone (studio_id, phone_norm),
  KEY idx_leads_stage (studio_id, stage),
  KEY idx_leads_ref (studio_id, ref),
  CONSTRAINT chk_leads_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_leads_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Customer & vehicle directory
CREATE TABLE crm_customers (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  name VARCHAR(160) NULL,
  phone_norm VARCHAR(15) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  phone_live VARCHAR(15) AS (IF(deleted_at IS NULL, phone_norm, NULL)) STORED,
  PRIMARY KEY (studio_id, id),
  KEY idx_customers_seq (studio_id, change_seq),
  UNIQUE KEY uq_customers_phone_live (studio_id, phone_live),
  KEY idx_customers_name (studio_id, name),
  CONSTRAINT chk_customers_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_customers_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Job cards
CREATE TABLE crm_job_cards (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  customer_name VARCHAR(160) NULL,
  phone_norm VARCHAR(15) NULL,
  service_status VARCHAR(32) NULL,
  payment_status VARCHAR(32) NULL,
  total_amount DECIMAL(12,2) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_job_cards_seq (studio_id, change_seq),
  KEY idx_jobcards_phone (studio_id, phone_norm),
  KEY idx_jobcards_status (studio_id, service_status),
  CONSTRAINT chk_job_cards_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_job_cards_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Tax invoices (id = invoice number)
CREATE TABLE crm_invoices (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  job_id VARCHAR(80) NULL,
  customer_name VARCHAR(160) NULL,
  phone_norm VARCHAR(15) NULL,
  status VARCHAR(32) NULL,
  amount DECIMAL(12,2) NULL,
  invoice_date VARCHAR(32) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_invoices_seq (studio_id, change_seq),
  KEY idx_invoices_job (studio_id, job_id),
  KEY idx_invoices_phone (studio_id, phone_norm),
  KEY idx_invoices_status (studio_id, status),
  CONSTRAINT chk_invoices_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_invoices_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Inventory products (stock is authoritative here, changed only via ledger)
CREATE TABLE crm_inventory_items (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  sku VARCHAR(64) NULL,
  name VARCHAR(190) NULL,
  category VARCHAR(64) NULL,
  stock INT NOT NULL DEFAULT 0,
  unit_cost DECIMAL(12,2) NULL,
  price DECIMAL(12,2) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  sku_live VARCHAR(64) AS (IF(deleted_at IS NULL AND sku IS NOT NULL AND sku <> '', sku, NULL)) STORED,
  PRIMARY KEY (studio_id, id),
  KEY idx_inventory_items_seq (studio_id, change_seq),
  UNIQUE KEY uq_inventory_sku_live (studio_id, sku_live),
  KEY idx_inventory_name (studio_id, name),
  CONSTRAINT chk_inventory_stock CHECK (stock >= 0),
  CONSTRAINT chk_inventory_items_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_inventory_items_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Membership plans
CREATE TABLE crm_membership_plans (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  name VARCHAR(160) NULL,
  price DECIMAL(12,2) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_membership_plans_seq (studio_id, change_seq),
  CONSTRAINT chk_membership_plans_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_membership_plans_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Enrolled memberships
CREATE TABLE crm_memberships (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  member_no VARCHAR(64) NULL,
  customer_name VARCHAR(160) NULL,
  phone_norm VARCHAR(15) NULL,
  status VARCHAR(32) NULL,
  expiry_date VARCHAR(32) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_memberships_seq (studio_id, change_seq),
  KEY idx_memberships_phone (studio_id, phone_norm),
  CONSTRAINT chk_memberships_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_memberships_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- PPF / ceramic warranty certificates
CREATE TABLE crm_warranties (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  cert_no VARCHAR(64) NULL,
  customer_name VARCHAR(160) NULL,
  phone_norm VARCHAR(15) NULL,
  status VARCHAR(32) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_warranties_seq (studio_id, change_seq),
  KEY idx_warranties_cert (studio_id, cert_no),
  KEY idx_warranties_phone (studio_id, phone_norm),
  CONSTRAINT chk_warranties_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_warranties_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Expense ledger
CREATE TABLE crm_expenses (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  category VARCHAR(64) NULL,
  amount DECIMAL(12,2) NULL,
  expense_date VARCHAR(32) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_expenses_seq (studio_id, change_seq),
  KEY idx_expenses_date (studio_id, expense_date),
  CONSTRAINT chk_expenses_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_expenses_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Team / employees
CREATE TABLE crm_staff (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  name VARCHAR(160) NULL,
  role VARCHAR(80) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_staff_seq (studio_id, change_seq),
  CONSTRAINT chk_staff_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_staff_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Salary payouts
CREATE TABLE crm_salary_payouts (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  staff_name VARCHAR(160) NULL,
  month VARCHAR(32) NULL,
  net_salary DECIMAL(12,2) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_salary_payouts_seq (studio_id, change_seq),
  KEY idx_salary_month (studio_id, month),
  CONSTRAINT chk_salary_payouts_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_salary_payouts_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- WhatsApp campaigns
CREATE TABLE crm_campaigns (
  studio_id   INT UNSIGNED    NOT NULL,
  id          VARCHAR(80)     NOT NULL,
  version     INT UNSIGNED    NOT NULL DEFAULT 1,
  change_seq  BIGINT UNSIGNED NOT NULL,
  data        LONGTEXT        NOT NULL,
  name VARCHAR(160) NULL,
  status VARCHAR(32) NULL,
  created_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at  DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  created_by  INT UNSIGNED    NULL,
  updated_by  INT UNSIGNED    NULL,
  deleted_at  DATETIME(3)     NULL,
  PRIMARY KEY (studio_id, id),
  KEY idx_campaigns_seq (studio_id, change_seq),
  CONSTRAINT chk_campaigns_json CHECK (JSON_VALID(data)),
  CONSTRAINT fk_campaigns_studio FOREIGN KEY (studio_id) REFERENCES studios (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

