-- =============================================================================
-- 0022: OAuth sign-in for the remote MCP server (src/server/oauth).
--
-- An approved OAuth connection is a GRANT, stored as an api_keys row with kind = 'oauth'. Scopes, form limits,
-- burst and hourly limits, last-used tracking and revocation therefore work exactly as they do for API keys.
-- Its key_hash is the HMAC of a random value that is never shown to anyone, so it can never be used as a key.
-- Access and refresh tokens live in oauth_tokens and point at the grant. Every token and code is stored as an
-- HMAC (never in clear).
-- =============================================================================

ALTER TABLE api_keys ADD COLUMN kind TEXT NOT NULL DEFAULT 'key' CHECK (kind IN ('key', 'oauth'));
ALTER TABLE api_keys ADD COLUMN oauth_client_id TEXT;                     -- soft ref oauth_clients.id (kind = 'oauth')

CREATE TRIGGER trg_api_keys_kind_immutable
BEFORE UPDATE OF kind, oauth_client_id ON api_keys
WHEN NEW.kind IS NOT OLD.kind OR NEW.oauth_client_id IS NOT OLD.oauth_client_id
BEGIN
  SELECT RAISE(ABORT, 'api_keys: kind and oauth_client_id are immutable');
END;

-- -----------------------------------------------------------------------------
-- oauth_clients: dynamic client registration (RFC 7591). Public clients only (no secret; PKCE is required).
-- authorized_at stays NULL until someone approves the client once; the cron deletes such clients after 7 days.
-- -----------------------------------------------------------------------------
CREATE TABLE oauth_clients (
  id             TEXT    PRIMARY KEY,                               -- client_id: 'wffc_' + random
  name           TEXT    NOT NULL,
  redirect_uris  TEXT    NOT NULL CHECK (json_valid(redirect_uris) AND json_type(redirect_uris) = 'array'),
  client_uri     TEXT,
  ip_hash        TEXT,                                              -- HMAC of the registering IP
  authorized_at  INTEGER,
  created_at     INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_oauth_clients_unused ON oauth_clients(created_at) WHERE authorized_at IS NULL;

-- -----------------------------------------------------------------------------
-- oauth_requests: one /oauth/authorize call, from the redirect to the consent page until the code is redeemed.
--   id        = sha256 hex of the request handle in the consent page URL
--   decided_at: set once (approve or deny), so a request is answered only once
--   code_hash = HMAC of the authorization code (single use: UPDATE ... WHERE code_used_at IS NULL RETURNING)
-- -----------------------------------------------------------------------------
CREATE TABLE oauth_requests (
  id               TEXT    PRIMARY KEY,
  client_id        TEXT    NOT NULL,
  redirect_uri     TEXT    NOT NULL,
  state            TEXT,
  code_challenge   TEXT    NOT NULL,                                -- S256 only
  scopes           TEXT    NOT NULL CHECK (json_valid(scopes) AND json_type(scopes) = 'array'),
  resource         TEXT    NOT NULL,
  expires_at       INTEGER NOT NULL,
  decided_at       INTEGER,
  user_id          TEXT,
  grant_id         TEXT,                                            -- api_keys.id once approved
  code_hash        TEXT    UNIQUE,
  code_expires_at  INTEGER,
  code_used_at     INTEGER,
  created_at       INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_oauth_requests_expires ON oauth_requests(expires_at);

-- -----------------------------------------------------------------------------
-- oauth_tokens: access tokens (1 hour) and refresh tokens (60 days, rotated on every use).
--   used_at   : a refresh token that has been exchanged (rotation). Presenting it again is refused.
--   revoked_at: disconnected, revoked by the client, or revoked after suspected refresh-token theft.
-- -----------------------------------------------------------------------------
CREATE TABLE oauth_tokens (
  id          TEXT    PRIMARY KEY,                                  -- HMAC of the token
  kind        TEXT    NOT NULL CHECK (kind IN ('access', 'refresh')),
  grant_id    TEXT    NOT NULL,                                     -- api_keys.id (kind = 'oauth')
  client_id   TEXT    NOT NULL,
  resource    TEXT    NOT NULL,                                     -- audience: the MCP server URL
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER,
  revoked_at  INTEGER,
  created_at  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX idx_oauth_tokens_grant ON oauth_tokens(grant_id);
CREATE INDEX idx_oauth_tokens_expires ON oauth_tokens(expires_at);
