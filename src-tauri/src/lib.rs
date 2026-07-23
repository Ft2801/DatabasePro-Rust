mod auth;
mod commands;
mod config;
mod crypto;
mod db;
mod file_manager;
mod state;

use state::{AppPaths, AppState};
use std::fs;
use std::path::PathBuf;
use tauri::Manager;

const DB_FILE_NAME: &str = "database_avanzato.db";
const CONFIG_FILE_NAME: &str = "app_config.json";
const DEFAULT_PASSWORD: &str = "Admin1";

/// Determina la directory dati persistente dell'applicazione, usando la
/// directory dati applicativa standard fornita dal sistema operativo
/// (LocalAppData su Windows, Application Support su macOS, XDG data home
/// su Linux).
fn resolve_data_dir(app: &tauri::App) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = resolve_data_dir(app);
            fs::create_dir_all(&data_dir)?;

            let paths = AppPaths {
                db_path: data_dir.join(DB_FILE_NAME),
                auth_path: data_dir.join("auth.json"),
                db_key_path: data_dir.join("db_key.key"),
                files_key_path: data_dir.join("files_key.key"),
                files_dir: data_dir.join("files"),
                config_path: data_dir.join(CONFIG_FILE_NAME),
                data_dir,
            };

            fs::create_dir_all(&paths.files_dir)?;
            auth::ensure_password_file(&paths.auth_path, DEFAULT_PASSWORD)?;

            app.manage(AppState::new(paths));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::auth_login,
            commands::auth_change_password,
            commands::auth_is_authenticated,
            commands::db_open,
            commands::db_sync,
            commands::db_backup,
            commands::get_tables,
            commands::create_table,
            commands::drop_table,
            commands::get_columns,
            commands::add_column,
            commands::rename_column,
            commands::get_records,
            commands::insert_record,
            commands::update_record,
            commands::delete_record,
            commands::can_undo,
            commands::can_redo,
            commands::perform_undo,
            commands::perform_redo,
            commands::export_csv,
            commands::import_csv,
            commands::store_attachment,
            commands::read_attachment,
            commands::open_attachment,
            commands::delete_attachment,
            commands::read_local_file,
            commands::config_get,
            commands::config_set,
            commands::app_data_dir,
            commands::app_version,
        ])
        .run(tauri::generate_context!())
        .expect("errore durante l'avvio dell'applicazione Tauri");
}
