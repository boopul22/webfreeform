-- =============================================================================
-- 0019_email_polish: W1-E (docs/plan/12-full-parity-roadmap.md). Notification email polish.
--
-- Additive only. Both settings default to off, which is the new default look: empty fields are hidden and no
-- context block is shown.
-- =============================================================================

-- List fields with an empty value in notification emails (1), or leave them out (0, default).
ALTER TABLE forms ADD COLUMN email_show_empty INTEGER NOT NULL DEFAULT 0 CHECK (email_show_empty IN (0, 1));
-- Show where the submission came from (page or site URL, referrer and UTM tags when known) under the fields.
ALTER TABLE forms ADD COLUMN email_context INTEGER NOT NULL DEFAULT 0 CHECK (email_context IN (0, 1));
