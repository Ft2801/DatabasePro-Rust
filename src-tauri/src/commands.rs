//! Comandi Tauri: superficie di API invocabile dal frontend TypeScript
//! tramite `invoke()`. Ogni comando traduce gli errori interni in stringhe
//! leggibili per l'interfaccia utente.

use crate::auth;
use crate::crypto::EncryptionKey;
use crate::db::{CellValue, ColumnInfo, DatabaseManager, NewColumnSpec, TableData};
use crate::file_manager;
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::PathBuf;
use tauri::State;

type CmdResult<T> = Result<T, String>;

fn to_err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

// ---------------------------------------------------------------------
// Autenticazione
// ---------------------------------------------------------------------

#[tauri::command]
pub fn auth_login(state: State<AppState>, password: String) -> CmdResult<bool> {
    let ok = auth::verify_password(&state.paths.auth_path, &password);
    if ok {
        *state.authenticated.lock().unwrap() = true;
    }
    Ok(ok)
}

#[tauri::command]
pub fn auth_change_password(
    state: State<AppState>,
    current_password: String,
    new_password: String,
) -> CmdResult<()> {
    if !auth::verify_password(&state.paths.auth_path, &current_password) {
        return Err("Password attuale errata".to_string());
    }
    auth::set_password(&state.paths.auth_path, &new_password).map_err(to_err)?;
    Ok(())
}

#[tauri::command]
pub fn auth_is_authenticated(state: State<AppState>) -> bool {
    *state.authenticated.lock().unwrap()
}

// ---------------------------------------------------------------------
// Ciclo di vita database
// ---------------------------------------------------------------------

/// Apre il database cifrato (o lo crea al primo avvio) e la chiave per gli
/// allegati. Va chiamato dopo un login riuscito.
#[tauri::command]
pub fn db_open(state: State<AppState>) -> CmdResult<()> {
    let mut guard = state.db.lock().unwrap();
    if guard.is_some() {
        return Ok(());
    }
    let manager = DatabaseManager::open(&state.paths.db_path, &state.paths.db_key_path)
        .map_err(to_err)?;
    *guard = Some(manager);

    let files_key =
        EncryptionKey::load_or_create(&state.paths.files_key_path).map_err(to_err)?;
    *state.files_key.lock().unwrap() = Some(files_key);

    Ok(())
}

#[tauri::command]
pub fn db_sync(state: State<AppState>) -> CmdResult<()> {
    let mut guard = state.db.lock().unwrap();
    if let Some(mgr) = guard.as_mut() {
        mgr.sync().map_err(to_err)?;
    }
    Ok(())
}

#[tauri::command]
pub fn db_backup(state: State<AppState>) -> CmdResult<String> {
    let guard = state.db.lock().unwrap();
    let mgr = guard.as_ref().ok_or("Database non inizializzato")?;

    let timestamp = chrono::Local::now().format("%Y%m%d_%H%M%S");
    let backup_name = format!("backup_{}.db", timestamp);
    let backup_path = state.paths.data_dir.join(&backup_name);
    mgr.backup_to(&backup_path).map_err(to_err)?;
    Ok(backup_name)
}

// ---------------------------------------------------------------------
// Tabelle
// ---------------------------------------------------------------------

#[tauri::command]
pub fn get_tables(state: State<AppState>) -> CmdResult<Vec<String>> {
    let guard = state.db.lock().unwrap();
    let mgr = guard.as_ref().ok_or("Database non inizializzato")?;
    mgr.get_tables().map_err(to_err)
}

#[derive(Debug, Deserialize)]
pub struct ColumnSpecInput {
    pub name: String,
    pub col_type: String, // "TESTO" | "DATA" | "FILE"
}

#[tauri::command]
pub fn create_table(
    state: State<AppState>,
    table_name: String,
    columns: Vec<ColumnSpecInput>,
) -> CmdResult<()> {
    let specs: Vec<NewColumnSpec> = columns
        .into_iter()
        .map(|c| resolve_column_spec(&c.name, &c.col_type))
        .collect();

    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.create_table(&table_name, &specs).map_err(to_err)
}

#[tauri::command]
pub fn drop_table(state: State<AppState>, table_name: String) -> CmdResult<()> {
    // Prima di eliminare la tabella, rimuove i file fisici allegati alle
    // colonne FILE, per non lasciare allegati orfani su disco.
    cleanup_file_columns_for_table(&state, &table_name)?;

    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.drop_table(&table_name).map_err(to_err)
}

fn resolve_column_spec(name: &str, col_type: &str) -> NewColumnSpec {
    match col_type {
        "FILE" => NewColumnSpec {
            name: name.to_string(),
            sql_type: "TEXT".to_string(),
            special: Some("FILE".to_string()),
            extra: String::new(),
        },
        "DATA" => NewColumnSpec {
            name: name.to_string(),
            sql_type: "TEXT".to_string(),
            special: Some("DATE".to_string()),
            extra: String::new(),
        },
        _ => NewColumnSpec {
            name: name.to_string(),
            sql_type: "TEXT".to_string(),
            special: None,
            extra: String::new(),
        },
    }
}

// ---------------------------------------------------------------------
// Colonne
// ---------------------------------------------------------------------

#[tauri::command]
pub fn get_columns(state: State<AppState>, table_name: String) -> CmdResult<Vec<ColumnInfo>> {
    let guard = state.db.lock().unwrap();
    let mgr = guard.as_ref().ok_or("Database non inizializzato")?;
    mgr.get_columns(&table_name).map_err(to_err)
}

#[tauri::command]
pub fn add_column(
    state: State<AppState>,
    table_name: String,
    col_name: String,
    col_type: String,
) -> CmdResult<()> {
    let spec = resolve_column_spec(&col_name, &col_type);
    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.add_column(
        &table_name,
        &spec.name,
        &spec.sql_type,
        spec.special.as_deref(),
        &spec.extra,
    )
    .map_err(to_err)
}

#[tauri::command]
pub fn rename_column(
    state: State<AppState>,
    table_name: String,
    old_name: String,
    new_name: String,
) -> CmdResult<()> {
    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.rename_column(&table_name, &old_name, &new_name)
        .map_err(to_err)
}

// ---------------------------------------------------------------------
// Record
// ---------------------------------------------------------------------

#[tauri::command]
pub fn get_records(
    state: State<AppState>,
    table_name: String,
    search: Option<String>,
) -> CmdResult<TableData> {
    let guard = state.db.lock().unwrap();
    let mgr = guard.as_ref().ok_or("Database non inizializzato")?;
    mgr.get_records_filtered(&table_name, search.as_deref())
        .map_err(to_err)
}

fn value_to_cell(v: &Value) -> CellValue {
    match v {
        Value::Null => CellValue::Null,
        Value::String(s) => CellValue::Text(s.clone()),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                CellValue::Integer(i)
            } else {
                CellValue::Real(n.as_f64().unwrap_or(0.0))
            }
        }
        Value::Bool(b) => CellValue::Text(b.to_string()),
        other => CellValue::Text(other.to_string()),
    }
}

#[tauri::command]
pub fn insert_record(
    state: State<AppState>,
    table_name: String,
    data: std::collections::HashMap<String, Value>,
) -> CmdResult<i64> {
    let pairs: Vec<(String, CellValue)> = data
        .into_iter()
        .map(|(k, v)| (k, value_to_cell(&v)))
        .collect();
    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.insert_record(&table_name, &pairs).map_err(to_err)
}

#[tauri::command]
pub fn update_record(
    state: State<AppState>,
    table_name: String,
    record_id: i64,
    data: std::collections::HashMap<String, Value>,
) -> CmdResult<()> {
    let pairs: Vec<(String, CellValue)> = data
        .into_iter()
        .map(|(k, v)| (k, value_to_cell(&v)))
        .collect();
    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.update_record(&table_name, record_id, &pairs)
        .map_err(to_err)
}

#[tauri::command]
pub fn delete_record(state: State<AppState>, table_name: String, record_id: i64) -> CmdResult<()> {
    // Rimuove eventuali file fisici allegati al record prima di cancellarlo.
    cleanup_file_columns_for_record(&state, &table_name, record_id)?;

    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.delete_record(&table_name, record_id).map_err(to_err)
}

// ---------------------------------------------------------------------
// Undo / Redo
// ---------------------------------------------------------------------

#[tauri::command]
pub fn can_undo(state: State<AppState>) -> bool {
    let guard = state.db.lock().unwrap();
    guard.as_ref().map(|m| m.can_undo()).unwrap_or(false)
}

#[tauri::command]
pub fn can_redo(state: State<AppState>) -> bool {
    let guard = state.db.lock().unwrap();
    guard.as_ref().map(|m| m.can_redo()).unwrap_or(false)
}

#[tauri::command]
pub fn perform_undo(state: State<AppState>) -> CmdResult<String> {
    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.undo().map_err(to_err)
}

#[tauri::command]
pub fn perform_redo(state: State<AppState>) -> CmdResult<String> {
    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.redo().map_err(to_err)
}

// ---------------------------------------------------------------------
// Import / Export CSV
// ---------------------------------------------------------------------

#[tauri::command]
pub fn export_csv(state: State<AppState>, table_name: String, file_path: String) -> CmdResult<()> {
    let guard = state.db.lock().unwrap();
    let mgr = guard.as_ref().ok_or("Database non inizializzato")?;
    mgr.export_csv(&table_name, &PathBuf::from(file_path))
        .map_err(to_err)
}

#[tauri::command]
pub fn import_csv(state: State<AppState>, table_name: String, file_path: String) -> CmdResult<usize> {
    let mut guard = state.db.lock().unwrap();
    let mgr = guard.as_mut().ok_or("Database non inizializzato")?;
    mgr.import_csv(&table_name, &PathBuf::from(file_path))
        .map_err(to_err)
}

// ---------------------------------------------------------------------
// Allegati
// ---------------------------------------------------------------------

#[derive(Debug, Serialize)]
pub struct StoredFile {
    pub original_name: String,
    pub stored_name: String,
}

/// Salva un allegato ricevuto dal frontend come array di byte (dopo che
/// l'utente ha selezionato un file tramite il dialog nativo), cifrandolo
/// nella cartella allegati dell'app.
#[tauri::command]
pub fn store_attachment(
    state: State<AppState>,
    file_name: String,
    data: Vec<u8>,
) -> CmdResult<StoredFile> {
    let key_guard = state.files_key.lock().unwrap();
    let key = key_guard.as_ref().ok_or("Chiave file non inizializzata")?;

    let stored = file_manager::store_bytes(key, &state.paths.files_dir, &data, &file_name)
        .map_err(to_err)?;

    Ok(StoredFile {
        original_name: stored.original_name,
        stored_name: stored.stored_name,
    })
}

/// Decifra un allegato e lo restituisce come array di byte al frontend
/// (usato ad esempio per l'anteprima o il download).
#[tauri::command]
pub fn read_attachment(state: State<AppState>, stored_name: String) -> CmdResult<Vec<u8>> {
    let key_guard = state.files_key.lock().unwrap();
    let key = key_guard.as_ref().ok_or("Chiave file non inizializzata")?;

    file_manager::read_decrypted(key, &state.paths.files_dir, &stored_name).map_err(to_err)
}

/// Decifra un allegato in un file temporaneo e lo apre con l'applicazione
/// predefinita del sistema operativo.
#[tauri::command]
pub fn open_attachment(
    app: tauri::AppHandle,
    state: State<AppState>,
    stored_name: String,
    original_name: String,
) -> CmdResult<()> {
    let temp_path = {
        let key_guard = state.files_key.lock().unwrap();
        let key = key_guard.as_ref().ok_or("Chiave file non inizializzata")?;
        file_manager::decrypt_to_temp(key, &state.paths.files_dir, &stored_name, &original_name)
            .map_err(to_err)?
    };

    use tauri_plugin_opener::OpenerExt;
    app.opener()
        .open_path(temp_path.to_string_lossy().to_string(), None::<&str>)
        .map_err(to_err)
}

#[tauri::command]
pub fn delete_attachment(state: State<AppState>, stored_name: String) -> CmdResult<bool> {
    Ok(file_manager::delete_stored_file(
        &state.paths.files_dir,
        &stored_name,
    ))
}

/// Elimina tutti i file fisici associati a tutte le colonne FILE di una
/// tabella, richiamato prima di eliminare la tabella stessa.
fn cleanup_file_columns_for_table(state: &State<AppState>, table_name: &str) -> CmdResult<()> {
    let guard = state.db.lock().unwrap();
    let mgr = match guard.as_ref() {
        Some(m) => m,
        None => return Ok(()),
    };

    let columns = mgr.get_columns(table_name).map_err(to_err)?;
    let file_columns: Vec<&ColumnInfo> = columns
        .iter()
        .filter(|c| c.special_type.as_deref() == Some("FILE"))
        .collect();
    if file_columns.is_empty() {
        return Ok(());
    }

    let data = mgr.get_records(table_name).map_err(to_err)?;
    drop(guard);

    for record in &data.records {
        for col in &file_columns {
            let idx = columns
                .iter()
                .position(|c| c.name == col.name)
                .unwrap_or(0);
            if let Some(cell) = record.get(idx) {
                let raw = cell.as_text();
                if !raw.is_empty() {
                    for f in file_manager::parse_multi_file_value(&raw) {
                        file_manager::delete_stored_file(&state.paths.files_dir, &f.stored_name);
                    }
                }
            }
        }
    }
    Ok(())
}

/// Elimina i file fisici associati alle colonne FILE di un singolo record,
/// richiamato prima di eliminare il record stesso.
fn cleanup_file_columns_for_record(
    state: &State<AppState>,
    table_name: &str,
    record_id: i64,
) -> CmdResult<()> {
    let guard = state.db.lock().unwrap();
    let mgr = match guard.as_ref() {
        Some(m) => m,
        None => return Ok(()),
    };

    let columns = mgr.get_columns(table_name).map_err(to_err)?;
    let file_columns: Vec<usize> = columns
        .iter()
        .enumerate()
        .filter(|(_, c)| c.special_type.as_deref() == Some("FILE"))
        .map(|(i, _)| i)
        .collect();
    if file_columns.is_empty() {
        return Ok(());
    }

    let record = mgr
        .get_record_by_id(table_name, record_id)
        .map_err(to_err)?;
    drop(guard);

    if let Some(record) = record {
        for idx in file_columns {
            if let Some(cell) = record.get(idx) {
                let raw = cell.as_text();
                if !raw.is_empty() {
                    for f in file_manager::parse_multi_file_value(&raw) {
                        file_manager::delete_stored_file(&state.paths.files_dir, &f.stored_name);
                    }
                }
            }
        }
    }
    Ok(())
}

/// Legge un file dal percorso assoluto scelto dall'utente tramite il
/// selettore nativo. Usato invece dell'API del plugin fs lato frontend
/// perché i percorsi scelti dall'utente possono trovarsi in qualunque
/// posizione del filesystem, al di fuori dello scope statico configurato
/// nelle capabilities; un comando Rust dedicato non è soggetto a quello
/// scope e può leggere qualunque file leggibile dal processo.
#[tauri::command]
pub fn read_local_file(path: String) -> CmdResult<Vec<u8>> {
    std::fs::read(&path).map_err(to_err)
}

// ---------------------------------------------------------------------
// Configurazione applicazione
// ---------------------------------------------------------------------

#[tauri::command]
pub fn config_get(state: State<AppState>, key: String) -> CmdResult<Option<Value>> {
    let data = crate::config::load(&state.paths.config_path);
    Ok(crate::config::get(&data, &key))
}

#[tauri::command]
pub fn config_set(state: State<AppState>, key: String, value: Value) -> CmdResult<()> {
    let mut data = crate::config::load(&state.paths.config_path);
    crate::config::set(&state.paths.config_path, &mut data, &key, value).map_err(to_err)
}

#[tauri::command]
pub fn app_data_dir(state: State<AppState>) -> String {
    state.paths.data_dir.to_string_lossy().to_string()
}

#[tauri::command]
pub fn app_version(app: tauri::AppHandle) -> String {
    app.package_info().version.to_string()
}
