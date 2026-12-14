-- =============================================================================
-- 0014_notification_rules: W1-D (docs/plan/12-full-parity-roadmap.md). Email routing rules, daily digest and
-- custom HTML notification templates.
--
-- Additive only. Defaults keep today's behaviour: no condition (every recipient gets every submission), instant
-- delivery, digest hour 08:00 UTC (only used once a recipient is switched to the daily digest).
-- The custom HTML template is stored in forms.custom_template (0001_init.sql, unused until now). It is
-- app-validated (at most 20 KB) and sanitised on save and again on render (src/server/email/customHtml.ts).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- form_recipients: optional condition per recipient ("only when field X is / contains Y") and delivery mode.
-- cond_op is NULL when there is no condition. cond_value is NULL for is_empty / is_not_empty.
-- Routing (src/server/notifications/rules.ts): a recipient with a condition only gets matching submissions; when
-- no recipient matches, every To recipient gets it, so a submission is never emailed to nobody.
-- -----------------------------------------------------------------------------
ALTER TABLE form_recipients ADD COLUMN cond_field TEXT CHECK (cond_field IS NULL OR length(cond_field) BETWEEN 1 AND 100);
ALTER TABLE form_recipients ADD COLUMN cond_op TEXT CHECK (cond_op IS NULL OR cond_op IN ('is', 'is_not', 'contains', 'is_empty', 'is_not_empty'));
ALTER TABLE form_recipients ADD COLUMN cond_value TEXT CHECK (cond_value IS NULL OR length(cond_value) <= 200);
-- 'instant' = one email per submission (today); 'daily' = one digest email per day at forms.digest_hour UTC.
ALTER TABLE form_recipients ADD COLUMN frequency TEXT NOT NULL DEFAULT 'instant' CHECK (frequency IN ('instant', 'daily'));
-- The cron scans only daily recipients: partial index, tiny while few recipients use the digest.
CREATE INDEX idx_form_recipients_daily ON form_recipients(form_id, address_id) WHERE frequency = 'daily';

-- -----------------------------------------------------------------------------
-- forms: the UTC hour (0-23) when this form's daily digests go out.
-- -----------------------------------------------------------------------------
ALTER TABLE forms ADD COLUMN digest_hour INTEGER NOT NULL DEFAULT 8 CHECK (digest_hour BETWEEN 0 AND 23);

-- -----------------------------------------------------------------------------
-- digest_runs: one row per (form, recipient, UTC day). The cron inserts it (ON CONFLICT DO NOTHING) before it
-- enqueues the job, so a day's digest is scheduled once; the job claims it (claimed_at) before sending and sets
-- sent_at after, so a redelivered job never sends twice. Covers submissions with
-- window_start <= created_at < window_end; window_start is the previous run's window_end, so changing the hour
-- never lists a submission twice or skips one.
-- outcome: 'sent' | 'empty' (nothing to list, no email) | 'skipped' (recipient no longer deliverable)
--          | 'failed' (address rejected permanently). NULL while pending. Soft references (no FK), like the
-- other log tables: src/server/purge.ts deletes a form's rows; the cron drops rows after 35 days.
-- -----------------------------------------------------------------------------
CREATE TABLE digest_runs (
  form_id       TEXT    NOT NULL,
  address_id    TEXT    NOT NULL,
  day           TEXT    NOT NULL,                       -- 'YYYY-MM-DD' (UTC) of window_end
  window_start  INTEGER NOT NULL,
  window_end    INTEGER NOT NULL,
  enqueued_at   INTEGER NOT NULL,                       -- last time a job was put on the queue for this row
  attempts      INTEGER NOT NULL DEFAULT 1,             -- times enqueued (the sweeper re-enqueues lost jobs)
  claimed_at    INTEGER,                                -- a job is sending; released (NULL) after a temporary failure
  sent_at       INTEGER,                                -- finished (any outcome); never send again
  outcome       TEXT,
  listed        INTEGER,                                -- submissions in the email (including the "and N more")
  created_at    INTEGER NOT NULL,
  PRIMARY KEY (form_id, address_id, day)
) STRICT, WITHOUT ROWID;
-- Sweeper: unfinished runs whose job was lost. Partial, so finished rows are not indexed.
CREATE INDEX idx_digest_runs_pending ON digest_runs(enqueued_at) WHERE sent_at IS NULL;
CREATE INDEX idx_digest_runs_created ON digest_runs(created_at);
