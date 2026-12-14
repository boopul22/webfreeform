-- 0008_verification_sends: an append-only log of recipient verification emails, so the sending limits
-- (10 per account per 24 h; per target address in 30 days, 3 other accounts and 5 sends from one account,
-- T04) count real sends.
-- Before this, the limits counted email_tokens and recipient_addresses rows, which removing a linked email
-- deletes, so removing and re-adding an address reset every limit. Nothing deletes from this table except
-- the cron in src/worker.ts, once rows are older than the longest window.
CREATE TABLE verification_sends (
  id          TEXT    PRIMARY KEY,
  owner_id    TEXT    NOT NULL,                  -- the account that asked for the email (no FK: the log outlives deletes)
  email       TEXT    NOT NULL COLLATE NOCASE,   -- the target address
  created_at  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_verification_sends_owner ON verification_sends(owner_id, created_at);
CREATE INDEX idx_verification_sends_email ON verification_sends(email, created_at);
