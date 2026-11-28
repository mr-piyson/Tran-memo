-- Sessions remain valid until the user signs out. NULL means no expiry.
UPDATE sessions SET expires_at = NULL WHERE expires_at IS NOT NULL;

ALTER TABLE sessions ALTER COLUMN expires_at DROP NOT NULL;
