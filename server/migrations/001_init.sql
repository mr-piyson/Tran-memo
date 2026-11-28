CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sync_rows (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  public_id uuid NOT NULL,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz,
  deleted_group_id uuid,
  revision bigint NOT NULL DEFAULT 0,
  hlc text NOT NULL,
  device_id uuid NOT NULL,
  server_seq bigint,
  PRIMARY KEY (user_id, entity_type, public_id)
);

CREATE INDEX IF NOT EXISTS sync_rows_user_entity_idx
  ON sync_rows (user_id, entity_type);
CREATE INDEX IF NOT EXISTS sync_rows_hlc_idx
  ON sync_rows (hlc);

CREATE TABLE IF NOT EXISTS sync_changes (
  seq bigserial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  entity_type text NOT NULL,
  record_public_id uuid NOT NULL,
  operation text NOT NULL,
  payload jsonb NOT NULL,
  hlc text NOT NULL,
  device_id uuid NOT NULL,
  changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sync_changes_user_seq_idx
  ON sync_changes (user_id, seq);

CREATE TABLE IF NOT EXISTS applied_mutations (
  mutation_id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  applied_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS applied_mutations_user_idx
  ON applied_mutations (user_id);

CREATE TABLE IF NOT EXISTS sync_device_state (
  user_id uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  device_id uuid NOT NULL,
  last_pull_seq bigint NOT NULL DEFAULT 0,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, device_id)
);
