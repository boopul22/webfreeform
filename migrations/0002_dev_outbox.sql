-- Migration 0002: dev_outbox. Local development only: the capture mail driver writes here
-- instead of sending real email, so the dev site can show exactly what would have been sent.
CREATE TABLE dev_outbox (
  id          TEXT    PRIMARY KEY,               -- 'msg_' ULID
  to_email    TEXT    NOT NULL,
  from_header TEXT    NOT NULL,
  reply_to    TEXT,
  subject     TEXT    NOT NULL,
  text_body   TEXT    NOT NULL,
  html_body   TEXT,
  headers     TEXT    NOT NULL DEFAULT '{}' CHECK (json_valid(headers)),
  created_at  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
