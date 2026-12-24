-- 003: e-mail log (resend from admin) and password reset.
--
-- Only ADDS things, so the code that is live before this migration keeps
-- working after it (the migration can run before the new code is deployed).
--
--  1. users.password_changed_at: sessions created before a password reset
--     stop working.
--  2. email_log: one row per e-mail (sent, failed or skipped) with what is
--     needed to send it again. Never stores a password-reset link.
--  3. password_reset_tokens: only a SHA-256 hash of each link token is kept,
--     so a database leak cannot be used to reset passwords.

ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMPTZ;

CREATE TABLE email_log (
  id                  SERIAL PRIMARY KEY,
  kind                VARCHAR(30)  NOT NULL
                      CHECK (kind IN ('welcome', 'order_received', 'order_status',
                                      'order_cancelled', 'password_reset', 'admin_new_order')),
  to_email            VARCHAR(255) NOT NULL,
  subject             TEXT         NOT NULL,
  user_id             INT REFERENCES users(id)  ON DELETE RESTRICT,
  order_id            INT REFERENCES orders(id) ON DELETE RESTRICT,
  data                JSONB        NOT NULL DEFAULT '{}'::jsonb,
  status              VARCHAR(10)  NOT NULL DEFAULT 'pending'
                      CHECK (status IN ('pending', 'sent', 'failed', 'skipped')),
  provider            VARCHAR(20),
  provider_message_id TEXT,
  error               TEXT,
  attempts            INT          NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  last_attempt_at     TIMESTAMPTZ,
  sent_at             TIMESTAMPTZ
);
CREATE INDEX idx_email_log_created ON email_log (created_at DESC);
CREATE INDEX idx_email_log_problems ON email_log (created_at DESC) WHERE status IN ('failed', 'skipped');

CREATE TRIGGER no_delete_email_log   BEFORE DELETE   ON email_log FOR EACH ROW       EXECUTE FUNCTION veva_prevent_delete();
CREATE TRIGGER no_truncate_email_log BEFORE TRUNCATE ON email_log FOR EACH STATEMENT EXECUTE FUNCTION veva_prevent_truncate();

CREATE TABLE password_reset_tokens (
  id           SERIAL PRIMARY KEY,
  user_id      INT         NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  token_hash   CHAR(64)    NOT NULL UNIQUE,
  expires_at   TIMESTAMPTZ NOT NULL,
  used_at      TIMESTAMPTZ,
  requested_ip TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_reset_tokens_user ON password_reset_tokens (user_id, created_at DESC);
