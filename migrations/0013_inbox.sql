-- 0013_inbox (W1-C, docs/plan/12-full-parity-roadmap.md): inbox upgrade and per-form insights. Additive only.
--
-- submissions.is_starred already exists (0001). New nullable columns, so existing rows and older code are unchanged:
--   archived_at       ms; NULL = in the inbox. The default inbox view hides archived rows.
--   lead_status       new | contacted | qualified | won | lost, or NULL (not tracked).
--   assignee_user_id  users.id of the workspace owner or one of its members (soft reference, checked by the app).
--   follow_up_at      'YYYY-MM-DD' (a date, no time zone), or NULL.
--   edited_at         ms of the last edit of the field values in the dashboard, or NULL.
--   source_meta       JSON object with the visitor's first-touch source: utm_source, utm_medium, utm_campaign,
--                     utm_term, utm_content, referrer (origin + path), referrer_host. Each value is capped by the app.
ALTER TABLE submissions ADD COLUMN archived_at INTEGER;
ALTER TABLE submissions ADD COLUMN lead_status TEXT CHECK (lead_status IS NULL OR lead_status IN ('new', 'contacted', 'qualified', 'won', 'lost'));
ALTER TABLE submissions ADD COLUMN assignee_user_id TEXT;
ALTER TABLE submissions ADD COLUMN follow_up_at TEXT;
ALTER TABLE submissions ADD COLUMN edited_at INTEGER;
ALTER TABLE submissions ADD COLUMN source_meta TEXT CHECK (source_meta IS NULL OR json_valid(source_meta));

-- HOT: the default inbox view (not archived), newest first: WHERE form_id=? AND is_spam=? AND archived_at IS NULL AND id < ?
-- Partial, so archiving keeps the default view an index range scan however many rows are archived.
CREATE INDEX idx_submissions_form_live ON submissions(form_id, is_spam, id) WHERE archived_at IS NULL;

-- Internal notes on a submission, written in the dashboard. Soft references (like deliveries): they go with their
-- submission (app/submissions.ts delete, retention.ts submissionLogDeletes, purge.ts form purge).
CREATE TABLE submission_notes (
  id             TEXT    PRIMARY KEY,                -- 'note_' ULID
  submission_id  TEXT    NOT NULL,                   -- submissions.id
  form_id        TEXT    NOT NULL,                   -- forms.id (form purge)
  author_user_id TEXT,                               -- users.id; NULL for automatic notes
  body           TEXT    NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at     INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_submission_notes_sub ON submission_notes(submission_id, created_at);
CREATE INDEX idx_submission_notes_form ON submission_notes(form_id);
