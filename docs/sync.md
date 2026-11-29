# Offline-first sync (Phase 1)

The Tauri build keeps SQLite as the working copy. Every local mutation updates the row, increments its revision/HLC and appends a full snapshot to `outbox`. `syncNow()` pushes those snapshots to the Elysia server, then pulls changes after the last server sequence and applies them locally.

## Data model

Synced tables (`entities`, `invoices`, `invoice_lines`, `categories`) carry:

- `public_id` — UUIDv4, the stable identity across devices (numeric `id` stays local)
- `updated_at`, `revision`, `hlc`, `device_id` — Last Write Wins metadata
- `deleted_at`, `deleted_group_id` — tombstones; deleted rows stay forever and can be restored from Trash
- `server_seq` — the last server change applied to the row

Foreign keys in sync payloads are public IDs (`entityPublicId`, `invoicePublicId`, `categoryPublicId`), never local numeric IDs.

Control tables: `outbox`, `sync_state`, `sync_events`. A remote change is applied immediately and recorded in `sync_events` with `seen_at = NULL` as the unread feed.

## Conflict policy

Last Write Wins using `(hlc, deviceId)`. The HLC is `ISO timestamp|counter|device UUID`; it observes remote stamps so a device that was offline stays behind the newest edit it has seen. There is no conflict UI.

## Compatibility gate

All sync requests send:

```text
X-Sync-Protocol: tran-ledger-sync
X-Sync-Api-Version: 1
X-Client-Schema-Version: 8
```

`GET /sync/version` is the handshake. A mismatch returns HTTP 426 with `{ "code": "API_VERSION_MISMATCH" }`; the client marks sync as `blocked` and continues working offline.

## Server and auth

The PostgreSQL/Elysia server lives in `server/`. See `server/README.md` for setup. Accounts are per-user; every row and change is scoped by `user_id` from the authenticated session. Session tokens are stored in the OS keychain (Android uses a private app-data file as a fallback); each desktop/mobile target enables its native keyring backend explicitly, because keyring otherwise falls back to an in-memory mock that loses the token between sign-in and sync. The API also serves a standalone browser console at `http://<server>:3000/admin` for creating the first admin and managing accounts without the desktop app.

Sync API requests time out after 10 seconds, so an IP that is not hosting the API fails with a visible error instead of leaving **Check connection** loading forever.

`fetch` in the Tauri WebView needs no `@tauri-apps/plugin-http` capability. Android already declares `INTERNET`; `src-tauri/gen/android/app/build.gradle.kts` also enables cleartext traffic in release builds so a plain-HTTP LAN sync server works. macOS and iOS use `src-tauri/Info.plist` / `src-tauri/Info.ios.plist` to allow local (and plain-HTTP) connections. Desktop Windows/Linux need no app configuration, though the OS firewall may prompt. Prefer HTTPS for servers outside your LAN.

## WebSocket

`/sync/ws` is initialized with authenticated per-user channels and a publish bus for future notifications. Sync data is not sent over WebSocket in Phase 1; the worker later uses it only as a wake-up signal for a normal HTTP pull.

## UI

Settings → Data has server URL, a **Check connection** step that verifies the handshake and shows errors, then an email/password dialog for first-admin creation or sign-in, plus **Sync now** and the unread remote-updates feed. On first contact with a fresh server the app opens the one-time **Create admin** screen; once an admin exists that screen is unavailable and public sign-up is closed. Admins get an **Accounts** sidebar panel to create, edit, and disable accounts (a disable keeps all synced data). The sidebar's **Trash** panel lists tombstones in a virtualized list with type/search filters and restores whole deletion groups. The browser preview intentionally has no sync support.
