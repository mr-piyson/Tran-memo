#[cfg(target_os = "android")]
use std::fs;
#[cfg(target_os = "android")]
use tauri::Manager;
use tauri_plugin_sql::{Migration, MigrationKind};

#[cfg(not(target_os = "android"))]
const TOKEN_SERVICE: &str = "tran-ledger-sync";
#[cfg(not(target_os = "android"))]
const TOKEN_ACCOUNT: &str = "session";

#[cfg(not(target_os = "android"))]
fn token_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(TOKEN_SERVICE, TOKEN_ACCOUNT).map_err(|error| error.to_string())
}

#[cfg(target_os = "android")]
fn token_path(app: &tauri::AppHandle) -> Result<std::path::PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("sync-token"))
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn sync_get_token(app: tauri::AppHandle) -> Result<Option<String>, String> {
    #[cfg(target_os = "android")]
    {
        let path = token_path(&app)?;
        if !path.exists() {
            return Ok(None);
        }
        fs::read_to_string(path)
            .map(Some)
            .map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        match token_entry()?.get_password() {
            Ok(token) => Ok(Some(token)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(error) => Err(error.to_string()),
        }
    }
}

#[tauri::command]
fn sync_set_token(app: tauri::AppHandle, token: String) -> Result<(), String> {
    if token.trim().is_empty() {
        return Err("Token cannot be empty".to_string());
    }
    #[cfg(target_os = "android")]
    {
        fs::write(token_path(&app)?, token.trim()).map_err(|error| error.to_string())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        token_entry()?
            .set_password(token.trim())
            .map_err(|error| error.to_string())
    }
}

#[tauri::command]
fn sync_delete_token(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let path = token_path(&app)?;
        if path.exists() {
            fs::remove_file(path).map_err(|error| error.to_string())?;
        }
        Ok(())
    }
    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        match token_entry()?.delete_credential() {
            Ok(()) => Ok(()),
            Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(error.to_string()),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let migrations = vec![
        Migration {
            version: 1,
            description: "create_entries_table",
            sql: "CREATE TABLE IF NOT EXISTS entries (
                     id INTEGER PRIMARY KEY AUTOINCREMENT,
                     kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
                     amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
                     description TEXT NOT NULL,
                     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  );",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "create_notes_and_link_entries",
            sql: "CREATE TABLE IF NOT EXISTS notes (
                     id INTEGER PRIMARY KEY AUTOINCREMENT,
                     title TEXT NOT NULL,
                     emoji TEXT NOT NULL DEFAULT '💬',
                     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                     updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  );
                  INSERT INTO notes (title, emoji) VALUES ('General', '💬');
                  CREATE TABLE entries_new (
                     id INTEGER PRIMARY KEY AUTOINCREMENT,
                     note_id INTEGER NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
                     kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
                     amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
                     description TEXT NOT NULL,
                     created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  );
                  INSERT INTO entries_new (id, note_id, kind, amount_cents, description, created_at)
                     SELECT id, 1, kind, amount_cents, description, created_at FROM entries;
                  DROP TABLE entries;
                  ALTER TABLE entries_new RENAME TO entries;
                  CREATE INDEX IF NOT EXISTS entries_note_id_idx ON entries(note_id);",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "dealers_and_ledger_notes",
            // Every existing note becomes a dealer and its entries move into
            // that dealer's first ledger note (IN-00001). Ledger note codes
            // use one global sequence; new codes are allocated by the app as
            // max(existing suffix) + 1.
            sql: "CREATE TABLE dealers (
                      id INTEGER PRIMARY KEY AUTOINCREMENT,
                      name TEXT NOT NULL,
                      phone TEXT NOT NULL DEFAULT '',
                      email TEXT NOT NULL DEFAULT '',
                      emoji TEXT NOT NULL DEFAULT '💬',
                      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                   );
                   CREATE TABLE ledger_notes (
                      id INTEGER PRIMARY KEY AUTOINCREMENT,
                      dealer_id INTEGER NOT NULL REFERENCES dealers(id) ON DELETE CASCADE,
                      code TEXT NOT NULL UNIQUE,
                      label TEXT,
                      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                   );
                   CREATE TABLE entries_new (
                      id INTEGER PRIMARY KEY AUTOINCREMENT,
                      ledger_note_id INTEGER NOT NULL REFERENCES ledger_notes(id) ON DELETE CASCADE,
                      kind TEXT NOT NULL CHECK (kind IN ('expense', 'income')),
                      amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
                      description TEXT NOT NULL,
                      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                   );
                   INSERT INTO dealers (id, name, emoji, created_at, updated_at)
                      SELECT id, title, emoji, created_at, updated_at FROM notes ORDER BY id;
                   INSERT INTO ledger_notes (dealer_id, code, created_at, updated_at)
                      SELECT id,
                             'IN-' || printf('%05d', (SELECT COUNT(*) FROM dealers d2 WHERE d2.id <= dealers.id)),
                             created_at, updated_at
                      FROM dealers ORDER BY id;
                   INSERT INTO entries_new (id, ledger_note_id, kind, amount_cents, description, created_at)
                      SELECT e.id, ln.id, e.kind, e.amount_cents, e.description, e.created_at
                      FROM entries e JOIN ledger_notes ln ON ln.dealer_id = e.note_id;
                   DROP TABLE entries;
                   ALTER TABLE entries_new RENAME TO entries;
                   DROP TABLE notes;
                   CREATE INDEX IF NOT EXISTS ledger_notes_dealer_id_idx ON ledger_notes(dealer_id);
                   CREATE INDEX IF NOT EXISTS entries_ledger_note_id_idx ON entries(ledger_note_id);",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "amounts_in_fils",
            // BHD has 3 decimals: 1 BD = 1000 fils. Earlier versions stored
            // 2-decimal cents, so scale every stored amount (including any
            // signed legacy values) by 10.
            sql: "UPDATE entries SET amount_cents = amount_cents * 10;",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "list_query_indexes",
            // Cover the ORDER BY on each hot list query so SQLite can scan the
            // index instead of sorting a temp table as the data grows.
            sql: "CREATE INDEX IF NOT EXISTS entries_note_created_idx ON entries(ledger_note_id, created_at DESC, id DESC);
                  CREATE INDEX IF NOT EXISTS ledger_notes_dealer_updated_idx ON ledger_notes(dealer_id, updated_at DESC);
                  CREATE INDEX IF NOT EXISTS dealers_updated_idx ON dealers(updated_at DESC, id DESC);",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 6,
            description: "generic_entities_invoices_and_settings",
            // The ledger is being reshaped: one generic Entity, Invoices with
            // categorised lines, and persisted app settings. Existing preview
            // data is intentionally not carried over (fresh start).
            sql: "DROP TABLE IF EXISTS entries;
                  DROP TABLE IF EXISTS ledger_notes;
                  DROP TABLE IF EXISTS dealers;
                  DROP TABLE IF EXISTS notes;
                  DROP TABLE IF EXISTS invoice_lines;
                  DROP TABLE IF EXISTS invoices;
                  DROP TABLE IF EXISTS categories;
                  DROP TABLE IF EXISTS entities;
                  DROP TABLE IF EXISTS settings;
                  CREATE TABLE entities (
                      id INTEGER PRIMARY KEY AUTOINCREMENT,
                      name TEXT NOT NULL,
                      kind TEXT,
                      phone TEXT NOT NULL DEFAULT '',
                      email TEXT NOT NULL DEFAULT '',
                      emoji TEXT NOT NULL DEFAULT '💬',
                      note TEXT NOT NULL DEFAULT '',
                      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  );
                  CREATE TABLE invoices (
                      id INTEGER PRIMARY KEY AUTOINCREMENT,
                      entity_id INTEGER NOT NULL REFERENCES entities(id) ON DELETE CASCADE,
                      code TEXT NOT NULL UNIQUE,
                      label TEXT,
                      issue_date TEXT NOT NULL DEFAULT (date('now')),
                      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  );
                  CREATE TABLE categories (
                      id INTEGER PRIMARY KEY AUTOINCREMENT,
                      name TEXT NOT NULL,
                      color TEXT NOT NULL DEFAULT '#8b5cf6',
                      sort_order INTEGER NOT NULL DEFAULT 0,
                      archived INTEGER NOT NULL DEFAULT 0,
                      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
                      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  );
                  CREATE TABLE invoice_lines (
                      id INTEGER PRIMARY KEY AUTOINCREMENT,
                      invoice_id INTEGER NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
                      category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
                      description TEXT NOT NULL,
                      amount_minor INTEGER NOT NULL CHECK (amount_minor > 0),
                      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
                  );
                  CREATE TABLE settings (
                      id INTEGER PRIMARY KEY CHECK (id = 1),
                      date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
                      direction TEXT NOT NULL CHECK (direction IN ('ltr', 'rtl')) DEFAULT 'ltr'
                  );
                  INSERT INTO settings (id, date_format, direction) VALUES (1, 'DD/MM/YYYY', 'ltr');
                  CREATE INDEX IF NOT EXISTS invoices_entity_id_idx ON invoices(entity_id);
                  CREATE INDEX IF NOT EXISTS categories_sort_order_idx ON categories(sort_order, id);
                  CREATE INDEX IF NOT EXISTS invoice_lines_invoice_created_idx ON invoice_lines(invoice_id, created_at DESC, id DESC);
                  CREATE INDEX IF NOT EXISTS invoice_lines_category_idx ON invoice_lines(category_id);
                  CREATE INDEX IF NOT EXISTS invoice_lines_created_idx ON invoice_lines(created_at);",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 7,
            description: "category_emoji",
            // Emoji is optional; existing categories simply have none.
            sql: "ALTER TABLE categories ADD COLUMN emoji TEXT NOT NULL DEFAULT '';",
            kind: MigrationKind::Up,
        },
        Migration {
            version: 8,
            description: "sync_metadata_outbox_and_trash",
            // Sync metadata is added as nullable/defaulted columns because
            // SQLite cannot add NOT NULL or UNIQUE columns with ALTER TABLE.
            // The store backfills public_id / hlc / device_id on first load;
            // the unique indexes below tolerate the temporary NULLs.
            sql: "ALTER TABLE entities ADD COLUMN public_id TEXT;
                   ALTER TABLE entities ADD COLUMN deleted_at TEXT;
                   ALTER TABLE entities ADD COLUMN deleted_group_id TEXT;
                   ALTER TABLE entities ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
                   ALTER TABLE entities ADD COLUMN hlc TEXT NOT NULL DEFAULT '';
                   ALTER TABLE entities ADD COLUMN device_id TEXT NOT NULL DEFAULT '';
                   ALTER TABLE entities ADD COLUMN server_seq INTEGER;
                   ALTER TABLE invoices ADD COLUMN public_id TEXT;
                   ALTER TABLE invoices ADD COLUMN deleted_at TEXT;
                   ALTER TABLE invoices ADD COLUMN deleted_group_id TEXT;
                   ALTER TABLE invoices ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
                   ALTER TABLE invoices ADD COLUMN hlc TEXT NOT NULL DEFAULT '';
                   ALTER TABLE invoices ADD COLUMN device_id TEXT NOT NULL DEFAULT '';
                   ALTER TABLE invoices ADD COLUMN server_seq INTEGER;
                   ALTER TABLE categories ADD COLUMN public_id TEXT;
                   ALTER TABLE categories ADD COLUMN deleted_at TEXT;
                   ALTER TABLE categories ADD COLUMN deleted_group_id TEXT;
                   ALTER TABLE categories ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
                   ALTER TABLE categories ADD COLUMN hlc TEXT NOT NULL DEFAULT '';
                   ALTER TABLE categories ADD COLUMN device_id TEXT NOT NULL DEFAULT '';
                   ALTER TABLE categories ADD COLUMN server_seq INTEGER;
                   ALTER TABLE invoice_lines ADD COLUMN public_id TEXT;
                   ALTER TABLE invoice_lines ADD COLUMN updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
                   ALTER TABLE invoice_lines ADD COLUMN deleted_at TEXT;
                   ALTER TABLE invoice_lines ADD COLUMN deleted_group_id TEXT;
                   ALTER TABLE invoice_lines ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
                   ALTER TABLE invoice_lines ADD COLUMN hlc TEXT NOT NULL DEFAULT '';
                   ALTER TABLE invoice_lines ADD COLUMN device_id TEXT NOT NULL DEFAULT '';
                   ALTER TABLE invoice_lines ADD COLUMN server_seq INTEGER;
                   CREATE UNIQUE INDEX IF NOT EXISTS entities_public_id_idx ON entities(public_id);
                   CREATE UNIQUE INDEX IF NOT EXISTS invoices_public_id_idx ON invoices(public_id);
                   CREATE UNIQUE INDEX IF NOT EXISTS categories_public_id_idx ON categories(public_id);
                   CREATE UNIQUE INDEX IF NOT EXISTS invoice_lines_public_id_idx ON invoice_lines(public_id);
                   CREATE INDEX IF NOT EXISTS entities_deleted_at_idx ON entities(deleted_at);
                   CREATE INDEX IF NOT EXISTS invoices_deleted_at_idx ON invoices(deleted_at);
                   CREATE INDEX IF NOT EXISTS categories_deleted_at_idx ON categories(deleted_at);
                   CREATE INDEX IF NOT EXISTS invoice_lines_deleted_at_idx ON invoice_lines(deleted_at);
                   CREATE TABLE outbox (
                       id TEXT PRIMARY KEY,
                       entity_type TEXT NOT NULL,
                       record_public_id TEXT NOT NULL,
                       operation TEXT NOT NULL,
                       payload TEXT NOT NULL,
                       hlc TEXT NOT NULL,
                       device_id TEXT NOT NULL,
                       created_at TEXT NOT NULL,
                       attempts INTEGER NOT NULL DEFAULT 0,
                       last_error TEXT
                   );
                   CREATE INDEX IF NOT EXISTS outbox_pending_idx ON outbox(attempts, created_at);
                   CREATE TABLE sync_state (
                       id INTEGER PRIMARY KEY CHECK (id = 1),
                       device_id TEXT NOT NULL,
                       user_id TEXT,
                       server_url TEXT NOT NULL DEFAULT '',
                       last_pull_seq INTEGER NOT NULL DEFAULT 0,
                       last_push_at TEXT,
                       last_pull_at TEXT,
                       status TEXT NOT NULL DEFAULT 'idle',
                       blocked_reason TEXT,
                       api_version INTEGER
                   );
                   INSERT OR IGNORE INTO sync_state (id, device_id) VALUES (1, lower(hex(randomblob(16))));
                   CREATE TABLE sync_events (
                       id INTEGER PRIMARY KEY AUTOINCREMENT,
                       server_seq INTEGER NOT NULL UNIQUE,
                       entity_type TEXT NOT NULL,
                       record_public_id TEXT NOT NULL,
                       operation TEXT NOT NULL,
                       summary TEXT NOT NULL,
                       payload TEXT NOT NULL,
                       received_at TEXT NOT NULL,
                       seen_at TEXT
                   );
                   CREATE INDEX IF NOT EXISTS sync_events_unread_idx ON sync_events(seen_at);",
            kind: MigrationKind::Up,
        },
    ];

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            sync_get_token,
            sync_set_token,
            sync_delete_token
        ])
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_contacts::init())
        .plugin(tauri_plugin_share::init())
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:ledger.db", migrations)
                .build(),
        )
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
