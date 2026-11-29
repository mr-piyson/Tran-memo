-- Account roles plus a soft-disable flag. Deleting an account never removes
-- its synced rows; disabled accounts simply cannot authenticate or sync.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'user'
    CHECK (role IN ('user', 'admin')),
  ADD COLUMN IF NOT EXISTS active boolean NOT NULL DEFAULT true;
