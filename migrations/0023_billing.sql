-- =============================================================================
-- 0023_billing: paid plans through Dodo Payments (owner decision 14 Dec 2026).
--
-- users.plan stays the one place the rest of the code reads. The billing module (src/server/billing) derives it
-- from the subscriptions below whenever a Dodo webhook arrives. Rows are kept per mode ('test' | 'live') so test
-- purchases never count once the live key is in use.
-- =============================================================================

-- One Dodo customer per account and mode, reused for every checkout so the customer portal shows all invoices.
CREATE TABLE billing_customers (
  user_id      TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mode         TEXT    NOT NULL CHECK (mode IN ('test', 'live')),
  customer_id  TEXT    NOT NULL,
  created_at   INTEGER NOT NULL,
  PRIMARY KEY (user_id, mode)
) STRICT, WITHOUT ROWID;
-- Webhook lookup: Dodo customer -> account.
CREATE UNIQUE INDEX idx_billing_customers_customer ON billing_customers(mode, customer_id);

-- The latest known state of each Dodo subscription.
CREATE TABLE subscriptions (
  id                    TEXT    PRIMARY KEY,                       -- Dodo subscription_id (sub_...)
  mode                  TEXT    NOT NULL CHECK (mode IN ('test', 'live')),
  user_id               TEXT    NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  customer_id           TEXT    NOT NULL,
  product_id            TEXT    NOT NULL,
  plan                  TEXT    NOT NULL,                          -- 'pro' | 'agency'
  interval              TEXT    NOT NULL CHECK (interval IN ('month', 'year')),
  status                TEXT    NOT NULL,                          -- Dodo status: pending, active, on_hold, cancelled, failed, expired
  current_period_end    INTEGER,                                   -- next_billing_date, ms epoch
  cancel_at_period_end  INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  event_at              INTEGER NOT NULL,                          -- timestamp of the newest event applied (older events are skipped)
  created_at            INTEGER NOT NULL,
  updated_at            INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
-- "This account's subscriptions" (billing page, plan derivation).
CREATE INDEX idx_subscriptions_user ON subscriptions(user_id, mode);

-- Webhook deliveries already handled (webhook-id header), so a retried delivery is applied once.
CREATE TABLE billing_events (
  id           TEXT    PRIMARY KEY,
  type         TEXT    NOT NULL,
  received_at  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
