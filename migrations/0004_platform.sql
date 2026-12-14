-- 0004_platform: per-submission sender overrides from the Web3Forms-style `from_name` and `replyto` fields.
-- Both are optional and validated in /submit (from_name: one line, <= 80 chars; reply_to: one plain address).
-- Additive only: older rows keep NULL and the consumer falls back to the form's from_name / the submitter email.
ALTER TABLE submissions ADD COLUMN from_name TEXT;
ALTER TABLE submissions ADD COLUMN reply_to TEXT;
