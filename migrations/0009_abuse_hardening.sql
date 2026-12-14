-- 0009_abuse_hardening: fixes from the 2026-12-13 security review.

-- notification_sends: one row per (submission, recipient address) once its notification email is claimed.
-- Queues deliver at least once, so a redelivered or retried notify job must not email the same person twice
-- ("one email per recipient"). sent_at NULL = a send is in flight or released after a temporary failure.
-- Rows go with their submission in the retention purge (src/server/retention.ts).
CREATE TABLE notification_sends (
  submission_id TEXT    NOT NULL,                          -- soft ref to submissions.id
  address_id    TEXT    NOT NULL,                          -- soft ref to recipient_addresses.id
  claimed_at    INTEGER NOT NULL,                          -- epoch ms of the current claim; 0 = released, retry at once
  sent_at       INTEGER,                                   -- epoch ms when the provider accepted it
  PRIMARY KEY (submission_id, address_id)
) STRICT, WITHOUT ROWID;

-- Per-IP daily cap per form (src/server/consumer.ts): count one IP's clean submissions to one form in 24 h.
-- Partial: rows without an IP hash (dashboard tests, local tools) are not indexed.
CREATE INDEX idx_submissions_form_ip ON submissions(form_id, ip_hash, created_at) WHERE ip_hash IS NOT NULL;
