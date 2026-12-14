-- 003: Immutable stock movement ledger. Every stock change (create, +stock, -use,
-- job-card consumption, manual correction, recovery import) writes one row here
-- in the same transaction as the stock update.
CREATE TABLE crm_inventory_movements (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  studio_id    INT UNSIGNED    NOT NULL,
  item_id      VARCHAR(80)     NOT NULL,
  delta        INT             NOT NULL,
  stock_before INT             NOT NULL,
  stock_after  INT             NOT NULL,
  reason       VARCHAR(32)     NOT NULL,
  ref_type     VARCHAR(32)     NULL,
  ref_id       VARCHAR(80)     NULL,
  note         VARCHAR(255)    NULL,
  user_id      INT UNSIGNED    NULL,
  created_at   DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  KEY idx_movements_item (studio_id, item_id, id),
  CONSTRAINT fk_movements_item FOREIGN KEY (studio_id, item_id) REFERENCES crm_inventory_items (studio_id, id),
  CONSTRAINT chk_movements_after CHECK (stock_after >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
