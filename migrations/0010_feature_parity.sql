-- =============================================================================
-- 0010_feature_parity: shared schema for the Web3Forms feature-parity phase (docs/plan/11-feature-parity.md).
-- One migration for every work package, so the packages never edit the schema in parallel.
--
-- Additive only. Every new column has a default (or is nullable) that keeps today's behaviour, so existing
-- forms, submissions and accounts work unchanged:
--  * new per-form switches default to OFF (visitor IP, grouping, uploads, keep forever, cc/webhook fields),
--  * spam level defaults to 'basic' (today's filter), recipients default to 'to' (today's single send).
-- Conventions from 0001_init.sql apply: STRICT, epoch-ms INTEGER timestamps, app-validated value sets that may
-- grow, final value sets as CHECKs. New tables use SOFT references (no FK), like the log tables, so the purge
-- job can delete them in any order; src/server/purge.ts deletes them explicitly.
-- Plan gates for these features live in code (src/server/app/features.ts), not in plans.features.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- forms: new per-form settings
-- -----------------------------------------------------------------------------
ALTER TABLE forms ADD COLUMN reply_to TEXT;                                                        -- fixed Reply-To (one address); NULL = submitter email
ALTER TABLE forms ADD COLUMN show_visitor_ip INTEGER NOT NULL DEFAULT 0 CHECK (show_visitor_ip IN (0, 1)); -- store raw IP and show it in email + dashboard (D9: off by default)
ALTER TABLE forms ADD COLUMN email_grouping INTEGER NOT NULL DEFAULT 0 CHECK (email_grouping IN (0, 1));   -- one mail thread per form (In-Reply-To / References)
ALTER TABLE forms ADD COLUMN spam_level TEXT NOT NULL DEFAULT 'basic';                             -- 'basic' | 'strict' (app-validated)
ALTER TABLE forms ADD COLUMN keep_forever INTEGER NOT NULL DEFAULT 0 CHECK (keep_forever IN (0, 1));       -- retention "never" (plan-gated in code)
ALTER TABLE forms ADD COLUMN uploads_enabled INTEGER NOT NULL DEFAULT 0 CHECK (uploads_enabled IN (0, 1)); -- accept file fields (R2)
ALTER TABLE forms ADD COLUMN autoresponder_daily_cap INTEGER CHECK (autoresponder_daily_cap IS NULL OR autoresponder_daily_cap > 0); -- NULL = plan cap
ALTER TABLE forms ADD COLUMN sort_order INTEGER;                                                   -- forms list drag order; NULL = newest first

-- form_recipients: To / Cc / Bcc. Each recipient still gets its own send; Cc addresses are listed in the Cc header
-- of the To copies, Bcc never appears anywhere. The set is final.
ALTER TABLE form_recipients ADD COLUMN delivery TEXT NOT NULL DEFAULT 'to' CHECK (delivery IN ('to', 'cc', 'bcc'));

-- -----------------------------------------------------------------------------
-- uploads: sniffing results and the input name the file came from
-- -----------------------------------------------------------------------------
ALTER TABLE uploads ADD COLUMN field_name TEXT;    -- form input name (e.g. "resume"); display only
ALTER TABLE uploads ADD COLUMN sniffed_type TEXT;  -- MIME decided from magic bytes, e.g. 'application/pdf'; NULL = not checked
ALTER TABLE uploads ADD COLUMN sha256 TEXT;        -- hex digest of the stored bytes (dedupe, malware lookups later)

-- -----------------------------------------------------------------------------
-- integrations / deliveries
-- -----------------------------------------------------------------------------
-- Non-secret display data (webhook host, Slack/Discord channel hint, Telegram chat title, spreadsheet name),
-- so the dashboard never needs to decrypt config_enc.
ALTER TABLE integrations ADD COLUMN config_public TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config_public));
ALTER TABLE deliveries ADD COLUMN duration_ms INTEGER;    -- request time of the last attempt
ALTER TABLE deliveries ADD COLUMN next_retry_at INTEGER;  -- when status = 'retrying': the queued retry time (display only)

-- -----------------------------------------------------------------------------
-- api_keys: where the key was last used (HMAC of the IP, like submissions.ip_hash)
-- -----------------------------------------------------------------------------
ALTER TABLE api_keys ADD COLUMN last_used_ip_hash TEXT;

-- -----------------------------------------------------------------------------
-- link_codes: short-lived one-time values for integration setup.
--   purpose 'telegram_start'  : deep link t.me/<bot>?start=<code> (D8)
--   purpose 'telegram_verify' : code the bot sends to a typed chat id / @channel, typed back by the owner
--   purpose 'google_oauth'    : OAuth state + PKCE verifier (data is encrypted by the app), bound to user_id
-- id = sha256(code). Single use: UPDATE ... SET used_at WHERE used_at IS NULL RETURNING.
-- -----------------------------------------------------------------------------
CREATE TABLE link_codes (
  id          TEXT    PRIMARY KEY,
  purpose     TEXT    NOT NULL,                                -- app-validated, see above
  owner_id    TEXT    NOT NULL,                                -- workspace owner (soft ref users.id)
  user_id     TEXT    NOT NULL,                                -- the signed-in user who started the flow
  form_id     TEXT,                                            -- soft ref forms.id
  data        TEXT    CHECK (data IS NULL OR json_valid(data)),
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER,
  created_at  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_link_codes_expires ON link_codes(expires_at);
CREATE INDEX idx_link_codes_owner ON link_codes(owner_id);

-- -----------------------------------------------------------------------------
-- autoresponder_sends: one row per autoresponse decision. Drives the caps (per form per day, per address per
-- form per day, per address per day across the instance) and makes the queue job idempotent (one per submission).
-- email_hash = HMAC(lowercased address) so the log never holds third-party addresses in clear.
-- -----------------------------------------------------------------------------
CREATE TABLE autoresponder_sends (
  id             TEXT    PRIMARY KEY,                          -- 'ars_' ULID
  form_id        TEXT    NOT NULL,
  owner_id       TEXT    NOT NULL,
  submission_id  TEXT    NOT NULL,
  email_hash     TEXT    NOT NULL,
  status         TEXT    NOT NULL CHECK (status IN ('claimed', 'sent', 'skipped', 'failed')),
  reason         TEXT,                                         -- skip reason: 'cap:form', 'cap:address', 'suppressed', ...
  created_at     INTEGER NOT NULL
) STRICT;
CREATE UNIQUE INDEX idx_autoresponder_sends_submission ON autoresponder_sends(submission_id);
CREATE INDEX idx_autoresponder_sends_email ON autoresponder_sends(email_hash, created_at);
CREATE INDEX idx_autoresponder_sends_form ON autoresponder_sends(form_id, created_at);

-- -----------------------------------------------------------------------------
-- Team: a workspace is an owner account. Members act on the owner's forms with a role.
-- The owner is implicit (users.id = owner_id) and never has a row here.
-- -----------------------------------------------------------------------------
CREATE TABLE workspace_members (
  owner_id    TEXT    NOT NULL,                                -- soft ref users.id (the workspace)
  user_id     TEXT    NOT NULL,                                -- soft ref users.id (the member)
  role        TEXT    NOT NULL,                                -- 'admin' | 'member' (app-validated)
  invited_by  TEXT,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (owner_id, user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_workspace_members_user ON workspace_members(user_id);

CREATE TABLE workspace_invites (
  id           TEXT    PRIMARY KEY,                            -- 'inv_' ULID
  owner_id     TEXT    NOT NULL,
  email        TEXT    NOT NULL COLLATE NOCASE,
  role         TEXT    NOT NULL,                               -- 'admin' | 'member'
  token_hash   TEXT    NOT NULL UNIQUE,                        -- sha256 of the emailed token
  invited_by   TEXT    NOT NULL,
  expires_at   INTEGER NOT NULL,
  accepted_at  INTEGER,
  revoked_at   INTEGER,
  created_at   INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_workspace_invites_owner ON workspace_invites(owner_id);
CREATE INDEX idx_workspace_invites_email ON workspace_invites(email);

-- -----------------------------------------------------------------------------
-- user_preferences: profile and account-email preferences. A missing row means the defaults below.
-- -----------------------------------------------------------------------------
CREATE TABLE user_preferences (
  user_id         TEXT    PRIMARY KEY,                         -- soft ref users.id
  timezone        TEXT,                                        -- IANA name, NULL = UTC
  monthly_report  INTEGER NOT NULL DEFAULT 1 CHECK (monthly_report IN (0, 1)),
  quota_alerts    INTEGER NOT NULL DEFAULT 1 CHECK (quota_alerts IN (0, 1)),
  workspace_name  TEXT,                                        -- shown to team members; NULL = owner name
  updated_at      INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- owner_email_log: idempotency for periodic account emails (monthly report, quota alerts).
CREATE TABLE owner_email_log (
  owner_id  TEXT    NOT NULL,
  kind      TEXT    NOT NULL,                                  -- 'monthly_report' | 'quota_90' | 'quota_100' (app-validated)
  period    TEXT    NOT NULL,                                  -- 'YYYY-MM'
  sent_at   INTEGER NOT NULL,
  PRIMARY KEY (owner_id, kind, period)
) STRICT, WITHOUT ROWID;

-- -----------------------------------------------------------------------------
-- plans: mirror the early-access limits so the table does not contradict the code map. The code map in
-- src/server/app/features.ts is what the Worker enforces for these features.
-- -----------------------------------------------------------------------------
-- Owner decision 2026-12-13: 10 MB total per submission on every plan.
UPDATE plans SET max_upload_bytes = 10485760 WHERE max_upload_bytes > 10485760;
UPDATE plans SET max_upload_bytes = 10485760, max_api_keys = 3,
  features = '{"turnstile":true,"webhooks":true,"uploads":true,"csv":true,"allowlist":true,"integrations":true,"api":true,"autoresponder":true,"earlyAccess":true}'
 WHERE id = 'free';
