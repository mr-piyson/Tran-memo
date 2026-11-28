use serde::{Deserialize, Serialize};
use tauri::{
    Runtime,
    plugin::{Builder, TauriPlugin},
};
#[cfg(mobile)]
use tauri::{Manager, plugin::PluginHandle};

#[cfg(target_os = "ios")]
tauri::ios_plugin_binding!(init_plugin_share);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareTextArgs {
    pub title: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SharePdfArgs {
    pub title: String,
    pub file_name: String,
    pub bytes: Vec<u8>,
}

#[cfg(mobile)]
struct Share<R: Runtime>(PluginHandle<R>);

#[cfg(mobile)]
fn safe_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|char| {
            if char.is_ascii_alphanumeric() || matches!(char, '-' | '_' | '.') {
                char
            } else {
                '-'
            }
        })
        .collect();
    let trimmed = cleaned.trim_matches(|char| char == '-' || char == '.');
    if trimmed.is_empty() {
        "invoice.pdf".to_string()
    } else if trimmed.to_ascii_lowercase().ends_with(".pdf") {
        trimmed.to_string()
    } else {
        format!("{trimmed}.pdf")
    }
}

/// Opens the platform share sheet with preformatted text.
#[tauri::command]
fn share_text<R: Runtime>(app: tauri::AppHandle<R>, args: ShareTextArgs) -> Result<(), String> {
    #[cfg(mobile)]
    {
        let handle = app
            .try_state::<Share<R>>()
            .ok_or_else(|| "share plugin is not initialized".to_string())?;
        handle
            .0
            .run_mobile_plugin("shareText", args)
            .map_err(|error| error.to_string())
    }

    #[cfg(desktop)]
    {
        let _ = (app, args);
        Err("Native sharing is only available on mobile".to_string())
    }
}

/// Writes the PDF to the app cache, then opens the mobile share sheet with it.
#[tauri::command]
fn share_pdf<R: Runtime>(app: tauri::AppHandle<R>, args: SharePdfArgs) -> Result<(), String> {
    #[cfg(mobile)]
    {
        use std::fs;

        let handle = app
            .try_state::<Share<R>>()
            .ok_or_else(|| "share plugin is not initialized".to_string())?;
        let directory = app
            .path()
            .cache_dir()
            .map_err(|error| error.to_string())?;
        fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
        let path = directory.join(safe_file_name(&args.file_name));
        fs::write(&path, &args.bytes).map_err(|error| error.to_string())?;

        handle
            .0
            .run_mobile_plugin(
                "shareFile",
                serde_json::json!({
                    "path": path.to_string_lossy(),
                    "mime": "application/pdf",
                    "title": args.title,
                }),
            )
            .map_err(|error| error.to_string())
    }

    #[cfg(desktop)]
    {
        let _ = (app, args);
        Err("Native sharing is only available on mobile".to_string())
    }
}

pub fn init<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("share")
        .setup(|_app, _api| {
            #[cfg(mobile)]
            {
                let (app, api) = (_app, _api);
                #[cfg(target_os = "android")]
                let handle = api.register_android_plugin("app.tauri.share", "SharePlugin")?;
                #[cfg(target_os = "ios")]
                let handle = api.register_ios_plugin(init_plugin_share)?;

                app.manage(Share(handle));
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![share_text, share_pdf])
        .build()
}
