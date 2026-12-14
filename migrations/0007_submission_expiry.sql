-- 0007_submission_expiry: the consumer now sets submissions.expires_at at insert, and the cron in src/worker.ts
-- deletes expired rows in bounded batches (src/server/retention.ts). Backfill rows stored before this change.
-- Same rule as expiresAtSql(): form retention_days, else the plan default (NULL = keep forever);
-- spam uses the plan's spam_retention_days, never longer than the clean retention. Missing plan row = Free values (30 / 7).
UPDATE submissions SET expires_at = (
  SELECT CASE
           WHEN submissions.is_spam = 1 THEN submissions.created_at + min(
             COALESCE(p.spam_retention_days, 7),
             COALESCE(CASE WHEN p.id IS NULL THEN COALESCE(f.retention_days, 30) ELSE COALESCE(f.retention_days, p.default_retention_days) END,
                      COALESCE(p.spam_retention_days, 7))) * 86400000
           WHEN (CASE WHEN p.id IS NULL THEN COALESCE(f.retention_days, 30) ELSE COALESCE(f.retention_days, p.default_retention_days) END) IS NULL THEN NULL
           ELSE submissions.created_at
                + (CASE WHEN p.id IS NULL THEN COALESCE(f.retention_days, 30) ELSE COALESCE(f.retention_days, p.default_retention_days) END) * 86400000
         END
    FROM forms f LEFT JOIN users u ON u.id = f.owner_id LEFT JOIN plans p ON p.id = COALESCE(u.plan, 'free')
   WHERE f.id = submissions.form_id)
WHERE expires_at IS NULL;
