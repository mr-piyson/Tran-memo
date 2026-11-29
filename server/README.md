# Tran Memo Sync Server

Phase 1 of the offline-first sync backend: PostgreSQL + ElysiaJS, multi-account
auth, a version-gated push/pull API, and an authenticated WebSocket bus reserved
for future notifications.

## Requirements

- Bun 1.x
- PostgreSQL 16 reachable at `DATABASE_URL`

## Local setup

```bash
cd server
cp .env.example .env
bun install
psql "$DATABASE_URL" -f migrations/001_init.sql
psql "$DATABASE_URL" -f migrations/002_sessions_never_expire.sql
psql "$DATABASE_URL" -f migrations/003_admin_accounts.sql
bun run dev
```

Run all three migrations once against your existing PostgreSQL database. On first
launch the client calls `GET /auth/status`; when `needsBootstrap` is `true` it
opens the Create admin screen, which posts to `POST /auth/bootstrap`. After the
first admin exists that endpoint always returns `409 ADMIN_EXISTS` and public
registration is closed.

## Scripts

- `bun run dev` — start with watch mode
- `bun run typecheck` — strict TypeScript check
- `bun run test` — vitest unit tests

## Auth

Passwords are hashed with argon2id (`@node-rs/argon2`). Login tokens are opaque
random strings; only their SHA-256 hash is stored in `sessions`. The raw token is
returned once from bootstrap/register/login and must be sent as
`Authorization: Bearer <token>`. Sessions do not expire; `/auth/logout` deletes
the current session. Disabled accounts cannot authenticate or sync.

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/auth/status` | no | → `{ needsBootstrap }` (no account details leaked) |
| POST | `/auth/bootstrap` | no | one-time `{ email, password }` → `{ token, user }`; then `409 ADMIN_EXISTS` |
| POST | `/auth/register` | no | open only until an admin exists; then `403 REGISTRATION_CLOSED` |
| POST | `/auth/login` | no | `{ email, password }` → `{ token, user }` |
| GET | `/auth/me` | yes | → `{ id, email, role, active, createdAt }` |
| POST | `/auth/logout` | yes | deletes the current session |

## Browser admin console

Open `http://<server>:3000/admin` (the API root redirects there). The page is
served by this server, calls the same-origin auth/admin endpoints, and needs no
build step or external assets. It shows the one-time Create admin form while
`/auth/status` reports `needsBootstrap`, then an admin sign-in and account
manager. The session token is kept in that browser's `localStorage`; signing out
clears it.

## Admin accounts

Only active admins may call these routes. Deleting an account only sets
`active = false`; sync rows and tombstones are never removed. Changing a
password, role or status revokes all of that account's sessions. An admin cannot
disable or demote themselves or the last active admin; such requests return
`409 LAST_ADMIN_OR_SELF`. Admin routes never expose another account's sync data.

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/admin/accounts?limit=50&offset=0` | → `{ accounts, total }`, limit capped at 200 |
| GET | `/admin/accounts/:id` | → account view |
| POST | `/admin/accounts` | `{ email, password, role? }` → account view |
| PATCH | `/admin/accounts/:id` | `{ email?, password?, role?, active? }` → account view |
| DELETE | `/admin/accounts/:id` | soft-disable → `{ ok: true }` |

Manual check with a fresh database: `GET /auth/status` → `needsBootstrap: true`;
`POST /auth/bootstrap` succeeds once, then returns `409 ADMIN_EXISTS`;
`POST /auth/register` now returns `403 REGISTRATION_CLOSED`. With the bootstrap
token, create a user, verify that user cannot call `/admin/accounts`, disable the
user, and confirm the old token is rejected by `/sync/pull`.

## Sync protocol

`GET /sync/version` is public and returns:

```json
{
  "protocol": "tran-ledger-sync",
  "apiVersion": 1,
  "minApiVersion": 1,
  "maxApiVersion": 1,
  "serverSchemaVersion": 8
}
```

Protected sync routes (`/sync/push`, `/sync/pull`, `/sync/ws`) require:

| Header | Value |
| --- | --- |
| `x-sync-protocol` | `tran-ledger-sync` |
| `x-sync-api-version` | `1` |
| `x-client-schema-version` | `8` |

CORS is enabled for the Tauri WebView origins (`tauri://localhost` and
`http://tauri.localhost`) and preflight `OPTIONS` requests are answered globally.

A protocol or API-version mismatch returns HTTP 426 with
`{ "code": "API_VERSION_MISMATCH", "expected": ..., "received": ... }`.
Missing headers return HTTP 400. The client schema version is required but is
not gated for equality in Phase 1.

### `POST /sync/push`

```json
{
  "mutations": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "entityType": "entities",
      "recordPublicId": "22222222-2222-4222-8222-222222222222",
      "operation": "upsert",
      "payload": { "name": "Example" },
      "hlc": "2026-01-01T00:00:00.000Z|0001|33333333-3333-4333-8333-333333333333",
      "deviceId": "33333333-3333-4333-8333-333333333333"
    }
  ]
}
```

The whole batch runs in one transaction. Mutation ids are idempotent. LWW
compares `(hlc, deviceId)` lexicographically; a losing mutation is recorded as
applied and returned in `authoritative` so the client can converge:

```json
{
  "accepted": ["11111111-1111-4111-8111-111111111111"],
  "serverSeq": 42,
  "authoritative": []
}
```

The authenticated `user_id` always comes from the session; no client-supplied
user id is trusted.

### `GET /sync/pull?since=0&deviceId=<uuid>`

Returns at most 500 `sync_changes` rows with `seq > since`, ordered by `seq`:

```json
{
  "changes": [
    {
      "seq": 42,
      "entityType": "entities",
      "recordPublicId": "22222222-2222-4222-8222-222222222222",
      "operation": "upsert",
      "payload": { "name": "Example" },
      "hlc": "2026-01-01T00:00:00.000Z|0001|33333333-3333-4333-8333-333333333333",
      "deviceId": "33333333-3333-4333-8333-333333333333",
      "changedAt": "2026-01-01T00:00:00.000Z"
    }
  ],
  "cursor": 42,
  "hasMore": false
}
```

`sync_device_state.last_pull_seq` and `last_seen_at` are updated on every pull.

## WebSocket

`GET /sync/ws` upgrades with `Upgrade: websocket`. Authentication uses the
subprotocol `bearer.<raw-token>`; an `Authorization: Bearer <raw-token>` header
is also accepted. The server echoes the selected bearer subprotocol.

A 30-second ping/pong heartbeat terminates unresponsive sockets, and sockets
are removed from the per-user registry on close.

Future server features can call the exported bus:

```ts
import { publish, SERVER_EVENTS } from './src/ws';

publish(userId, SERVER_EVENTS.SYNC_CHANGED, { entityType: 'invoices' });
```

`sync:changed` is declared but is **not** emitted in Phase 1; WebSocket
notifications will be enabled with the worker. No sync row data is sent over the
socket in this phase.
