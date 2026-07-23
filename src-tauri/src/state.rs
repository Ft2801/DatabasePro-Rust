//! Stato globale dell'applicazione condiviso tra i comandi Tauri.

use crate::crypto::EncryptionKey;
use crate::db::DatabaseManager;
use std::path::PathBuf;
use std::sync::Mutex;

pub struct AppPaths {
    pub data_dir: PathBuf,
    pub db_path: PathBuf,
    pub auth_path: PathBuf,
    pub db_key_path: PathBuf,
    pub files_key_path: PathBuf,
    pub files_dir: PathBuf,
    pub config_path: PathBuf,
}

pub struct AppState {
    pub paths: AppPaths,
    pub db: Mutex<Option<DatabaseManager>>,
    pub files_key: Mutex<Option<EncryptionKey>>,
    pub authenticated: Mutex<bool>,
}

impl AppState {
    pub fn new(paths: AppPaths) -> Self {
        Self {
            paths,
            db: Mutex::new(None),
            files_key: Mutex::new(None),
            authenticated: Mutex::new(false),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_paths() -> AppPaths {
        let base = std::env::temp_dir().join(format!("dbpro_state_{}", uuid::Uuid::new_v4().simple()));
        AppPaths {
            data_dir: base.clone(),
            db_path: base.join("db.sqlite"),
            auth_path: base.join("auth.json"),
            db_key_path: base.join("db.key"),
            files_key_path: base.join("files.key"),
            files_dir: base.join("files"),
            config_path: base.join("config.json"),
        }
    }

    #[test]
    fn new_state_starts_unauthenticated_and_empty() {
        let state = AppState::new(sample_paths());
        assert!(!*state.authenticated.lock().unwrap());
        assert!(state.db.lock().unwrap().is_none());
        assert!(state.files_key.lock().unwrap().is_none());
    }

    #[test]
    fn authentication_flag_is_mutable() {
        let state = AppState::new(sample_paths());
        *state.authenticated.lock().unwrap() = true;
        assert!(*state.authenticated.lock().unwrap());
    }
}
