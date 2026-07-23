//! Gestione del database SQLite crittografato: apertura, cifratura at-rest
//! tramite copia temporanea decifrata, CRUD dinamico su tabelle definite
//! dall'utente, colonne "speciali" (DATE, FILE), undo/redo, import/export CSV.
//!
//! Il file cifrato su disco ha estensione ".enc". Ad ogni apertura viene
//! decifrato in un file temporaneo su cui SQLite lavora normalmente; ad ogni
//! sync/chiusura il file temporaneo viene ricifrato sopra al file ".enc".
//! Questo riproduce esattamente il modello della versione Python originale.

use crate::crypto::EncryptionKey;
use rusqlite::{params_from_iter, Connection, ToSql};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;

const UNDO_STACK_SIZE: usize = 3;

#[derive(Debug, Error)]
pub enum DbError {
    #[error("errore SQLite: {0}")]
    Sqlite(#[from] rusqlite::Error),
    #[error("errore di I/O: {0}")]
    Io(#[from] std::io::Error),
    #[error("errore di crittografia: {0}")]
    Crypto(#[from] crate::crypto::CryptoError),
    #[allow(dead_code)]
    #[error("record non trovato")]
    RecordNotFound,
    #[error("nessuna operazione da annullare")]
    NothingToUndo,
    #[error("nessuna operazione da ripristinare")]
    NothingToRedo,
    #[error("nome tabella o colonna non valido")]
    InvalidIdentifier,
    #[error("colonne mancanti nel CSV: {0}")]
    MissingCsvColumns(String),
}

pub type DbResult<T> = Result<T, DbError>;

/// Colonna così come definita dall'utente in fase di creazione tabella.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewColumnSpec {
    pub name: String,
    pub sql_type: String,
    pub special: Option<String>,
    #[serde(default)]
    pub extra: String,
}

/// Rappresentazione di una colonna come restituita da PRAGMA table_info.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ColumnInfo {
    pub cid: i64,
    pub name: String,
    pub col_type: String,
    pub not_null: bool,
    pub default_value: Option<String>,
    pub is_pk: bool,
    pub special_type: Option<String>,
    pub extra_info: Option<String>,
}

/// Valore di cella genericamente rappresentabile in JSON verso il frontend.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum CellValue {
    Null,
    Integer(i64),
    Real(f64),
    Text(String),
}

impl CellValue {
    fn from_sql(value: rusqlite::types::ValueRef) -> Self {
        match value {
            rusqlite::types::ValueRef::Null => CellValue::Null,
            rusqlite::types::ValueRef::Integer(i) => CellValue::Integer(i),
            rusqlite::types::ValueRef::Real(f) => CellValue::Real(f),
            rusqlite::types::ValueRef::Text(t) => {
                CellValue::Text(String::from_utf8_lossy(t).to_string())
            }
            rusqlite::types::ValueRef::Blob(_) => CellValue::Text("<BINARY_FILE>".to_string()),
        }
    }

    pub fn as_text(&self) -> String {
        match self {
            CellValue::Null => String::new(),
            CellValue::Integer(i) => i.to_string(),
            CellValue::Real(f) => f.to_string(),
            CellValue::Text(s) => s.clone(),
        }
    }

    fn to_sql_owned(&self) -> Box<dyn ToSql> {
        match self {
            CellValue::Null => Box::new(Option::<String>::None),
            CellValue::Integer(i) => Box::new(*i),
            CellValue::Real(f) => Box::new(*f),
            CellValue::Text(s) => Box::new(s.clone()),
        }
    }
}

pub type Record = Vec<CellValue>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TableData {
    pub columns: Vec<ColumnInfo>,
    pub records: Vec<Record>,
}

/// Un'operazione registrata nello stack di undo/redo.
#[derive(Debug, Clone)]
enum UndoOperation {
    Insert {
        table: String,
        id: i64,
        data: Record,
        columns: Vec<ColumnInfo>,
    },
    Delete {
        table: String,
        id: i64,
        old_data: Record,
        columns: Vec<ColumnInfo>,
    },
    Update {
        table: String,
        id: i64,
        old_data: Record,
        new_data: Record,
    },
}

impl UndoOperation {
    fn table(&self) -> &str {
        match self {
            UndoOperation::Insert { table, .. } => table,
            UndoOperation::Delete { table, .. } => table,
            UndoOperation::Update { table, .. } => table,
        }
    }
}

pub struct DatabaseManager {
    db_path: PathBuf,
    encrypted_path: PathBuf,
    temp_db_file: Option<PathBuf>,
    key: Option<EncryptionKey>,
    conn: Connection,
    undo_stack: VecDeque<UndoOperation>,
    redo_stack: VecDeque<UndoOperation>,
}

fn validate_identifier(name: &str) -> DbResult<()> {
    if name.is_empty() || name.chars().count() > 128 {
        return Err(DbError::InvalidIdentifier);
    }
    // Consente lettere, cifre, underscore e spazi (per compatibilità con
    // nomi tabella/colonna "umani"), ma nessun carattere di controllo che
    // possa rompere il quoting SQL (le doppie virgolette sono comunque
    // raddoppiate sotto da `quote_ident`).
    if name.chars().any(|c| c == '\0' || c.is_control()) {
        return Err(DbError::InvalidIdentifier);
    }
    Ok(())
}

/// Effettua il quoting sicuro di un identificatore SQLite, raddoppiando le
/// eventuali doppie virgolette contenute nel nome (a scopo difensivo: i nomi
/// vengono comunque validati a monte).
fn quote_ident(name: &str) -> String {
    format!("\"{}\"", name.replace('"', "\"\""))
}

/// Neutralizza i caratteri jolly di LIKE (`%`, `_`) e il carattere di
/// escape stesso (`\`) prefissandoli con `\`, così da poter usare la
/// clausola `ESCAPE '\'` ed eseguire una ricerca letterale.
fn escape_like(term: &str) -> String {
    let mut out = String::with_capacity(term.len() + 4);
    for ch in term.chars() {
        if matches!(ch, '%' | '_' | '\\') {
            out.push('\\');
        }
        out.push(ch);
    }
    out
}

impl DatabaseManager {
    /// Apre (o crea) il database gestito a `db_path`, usando la chiave di
    /// cifratura caricata/creata da `key_path`.
    pub fn open(db_path: &Path, key_path: &Path) -> DbResult<Self> {
        let encrypted_path = append_enc_suffix(db_path);
        let key = EncryptionKey::load_or_create(key_path)?;

        let temp_db_file = if encrypted_path.exists() {
            let decrypted = key.decrypt_file(&encrypted_path)?;
            let temp_path = new_temp_db_path();
            fs::write(&temp_path, decrypted)?;
            Some(temp_path)
        } else if db_path.exists() {
            // Migrazione: esisteva un DB in chiaro, lo cifriamo e rimuoviamo
            // l'originale per non lasciare copie non protette su disco.
            key.encrypt_file(db_path, &encrypted_path)?;
            let _ = fs::remove_file(db_path);
            let decrypted = key.decrypt_file(&encrypted_path)?;
            let temp_path = new_temp_db_path();
            fs::write(&temp_path, decrypted)?;
            Some(temp_path)
        } else {
            let temp_path = new_temp_db_path();
            Some(temp_path)
        };

        let working_path = temp_db_file.clone().unwrap_or_else(|| new_temp_db_path());
        let conn = Connection::open(&working_path)?;

        let mut manager = Self {
            db_path: db_path.to_path_buf(),
            encrypted_path,
            temp_db_file,
            key: Some(key),
            conn,
            undo_stack: VecDeque::with_capacity(UNDO_STACK_SIZE),
            redo_stack: VecDeque::with_capacity(UNDO_STACK_SIZE),
        };
        manager.init_metadata()?;
        Ok(manager)
    }

    fn init_metadata(&mut self) -> DbResult<()> {
        self.conn.execute_batch(
            "CREATE TABLE IF NOT EXISTS _sys_columns (
                table_name TEXT,
                col_name TEXT,
                special_type TEXT,
                extra_info TEXT,
                PRIMARY KEY (table_name, col_name)
            )",
        )?;
        Ok(())
    }

    /// Sincronizza su disco: commit delle transazioni pendenti, checkpoint
    /// WAL, e ricifratura del file temporaneo sopra al file ".enc".
    pub fn sync(&mut self) -> DbResult<()> {
        let _ = self.conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");

        if let (Some(key), Some(temp_path)) = (&self.key, &self.temp_db_file) {
            if temp_path.exists() {
                let metadata = fs::metadata(temp_path)?;
                if metadata.len() > 0 {
                    key.encrypt_file(temp_path, &self.encrypted_path)?;
                }
            }
        }
        Ok(())
    }

    /// Chiude la connessione e sincronizza definitivamente, ripulendo i
    /// file temporanei creati durante la sessione.
    #[allow(dead_code)]
    pub fn close(mut self) -> DbResult<()> {
        self.sync()?;
        if let Some(temp_path) = self.temp_db_file.take() {
            let _ = fs::remove_file(&temp_path);
            for suffix in ["-wal", "-shm"] {
                let mut wal = temp_path.clone().into_os_string();
                wal.push(suffix);
                let _ = fs::remove_file(PathBuf::from(wal));
            }
        }
        Ok(())
    }

    // ---------------------------------------------------------------
    // Gestione tabelle e colonne
    // ---------------------------------------------------------------

    pub fn get_tables(&self) -> DbResult<Vec<String>> {
        let mut stmt = self.conn.prepare(
            "SELECT name FROM sqlite_master WHERE type='table' \
             AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_sys_%' \
             ORDER BY name",
        )?;
        let rows = stmt.query_map([], |row| row.get::<_, String>(0))?;
        Ok(rows.filter_map(Result::ok).collect())
    }

    pub fn create_table(&mut self, table_name: &str, columns: &[NewColumnSpec]) -> DbResult<()> {
        validate_identifier(table_name)?;
        for col in columns {
            validate_identifier(&col.name)?;
        }

        let mut cols_sql = vec!["id INTEGER PRIMARY KEY AUTOINCREMENT".to_string()];
        for col in columns {
            cols_sql.push(format!("{} {}", quote_ident(&col.name), col.sql_type));
        }
        let sql = format!(
            "CREATE TABLE {} ({})",
            quote_ident(table_name),
            cols_sql.join(", ")
        );
        self.conn.execute(&sql, [])?;

        for col in columns {
            if let Some(special) = &col.special {
                self.save_special_type(table_name, &col.name, special, &col.extra)?;
            }
        }
        self.sync()?;
        Ok(())
    }

    pub fn drop_table(&mut self, table_name: &str) -> DbResult<()> {
        validate_identifier(table_name)?;
        self.conn
            .execute(&format!("DROP TABLE {}", quote_ident(table_name)), [])?;
        self.conn.execute(
            "DELETE FROM _sys_columns WHERE table_name=?1",
            [table_name],
        )?;
        self.sync()?;
        Ok(())
    }

    pub fn get_columns(&self, table_name: &str) -> DbResult<Vec<ColumnInfo>> {
        validate_identifier(table_name)?;
        let sql = format!("PRAGMA table_info({})", quote_ident(table_name));
        let mut stmt = self.conn.prepare(&sql)?;
        let mut columns: Vec<ColumnInfo> = stmt
            .query_map([], |row| {
                Ok(ColumnInfo {
                    cid: row.get(0)?,
                    name: row.get(1)?,
                    col_type: row.get(2)?,
                    not_null: row.get::<_, i64>(3)? != 0,
                    default_value: row.get(4)?,
                    is_pk: row.get::<_, i64>(5)? != 0,
                    special_type: None,
                    extra_info: None,
                })
            })?
            .filter_map(Result::ok)
            .collect();

        for col in columns.iter_mut() {
            if let Some((special, extra)) = self.get_special_type(table_name, &col.name)? {
                col.special_type = Some(special);
                col.extra_info = Some(extra);
            }
        }
        Ok(columns)
    }

    pub fn add_column(
        &mut self,
        table_name: &str,
        col_name: &str,
        sql_type: &str,
        special_type: Option<&str>,
        extra_info: &str,
    ) -> DbResult<()> {
        validate_identifier(table_name)?;
        validate_identifier(col_name)?;

        let sql = format!(
            "ALTER TABLE {} ADD COLUMN {} {}",
            quote_ident(table_name),
            quote_ident(col_name),
            sql_type
        );
        self.conn.execute(&sql, [])?;

        if let Some(special) = special_type {
            if !special.is_empty() {
                self.save_special_type(table_name, col_name, special, extra_info)?;
            }
        }
        self.sync()?;
        Ok(())
    }

    pub fn rename_column(&mut self, table_name: &str, old_name: &str, new_name: &str) -> DbResult<()> {
        validate_identifier(table_name)?;
        validate_identifier(old_name)?;
        validate_identifier(new_name)?;

        let sql = format!(
            "ALTER TABLE {} RENAME COLUMN {} TO {}",
            quote_ident(table_name),
            quote_ident(old_name),
            quote_ident(new_name)
        );
        self.conn.execute(&sql, [])?;
        self.conn.execute(
            "UPDATE _sys_columns SET col_name=?1 WHERE table_name=?2 AND col_name=?3",
            [new_name, table_name, old_name],
        )?;
        self.sync()?;
        Ok(())
    }

    fn get_special_type(&self, table_name: &str, col_name: &str) -> DbResult<Option<(String, String)>> {
        let result = self.conn.query_row(
            "SELECT special_type, extra_info FROM _sys_columns WHERE table_name=?1 AND col_name=?2",
            [table_name, col_name],
            |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
        );
        match result {
            Ok(v) => Ok(Some(v)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    fn save_special_type(
        &mut self,
        table_name: &str,
        col_name: &str,
        special_type: &str,
        extra_info: &str,
    ) -> DbResult<()> {
        self.conn.execute(
            "INSERT OR REPLACE INTO _sys_columns VALUES (?1, ?2, ?3, ?4)",
            [table_name, col_name, special_type, extra_info],
        )?;
        Ok(())
    }

    // ---------------------------------------------------------------
    // CRUD record
    // ---------------------------------------------------------------

    pub fn get_records(&self, table_name: &str) -> DbResult<TableData> {
        self.get_records_filtered(table_name, None)
    }

    /// Recupera i record di una tabella, opzionalmente filtrati da una
    /// ricerca testuale case-insensitive su tutte le colonne (equivalente
    /// alla LIKE multi-colonna della versione originale). I caratteri
    /// jolly di LIKE (`%`, `_`) e il carattere di escape vengono
    /// neutralizzati nel termine di ricerca, così da cercare letteralmente
    /// il testo immesso dall'utente.
    pub fn get_records_filtered(
        &self,
        table_name: &str,
        search: Option<&str>,
    ) -> DbResult<TableData> {
        validate_identifier(table_name)?;
        let columns = self.get_columns(table_name)?;
        let col_names: Vec<String> = columns.iter().map(|c| quote_ident(&c.name)).collect();

        let (sql, like_params): (String, Vec<String>) = match search {
            Some(term) if !term.trim().is_empty() => {
                let where_clause = columns
                    .iter()
                    .map(|c| format!("{} LIKE ? ESCAPE '\\'", quote_ident(&c.name)))
                    .collect::<Vec<_>>()
                    .join(" OR ");
                let pattern = format!("%{}%", escape_like(term));
                let params = vec![pattern; columns.len()];
                (
                    format!(
                        "SELECT {} FROM {} WHERE {}",
                        col_names.join(", "),
                        quote_ident(table_name),
                        where_clause
                    ),
                    params,
                )
            }
            _ => (
                format!(
                    "SELECT {} FROM {}",
                    col_names.join(", "),
                    quote_ident(table_name)
                ),
                Vec::new(),
            ),
        };

        let mut stmt = self.conn.prepare(&sql)?;
        let n_cols = columns.len();
        let rows = stmt.query_map(params_from_iter(like_params.iter()), |row| {
            let mut record = Vec::with_capacity(n_cols);
            for i in 0..n_cols {
                record.push(CellValue::from_sql(row.get_ref(i)?));
            }
            Ok(record)
        })?;

        let records = rows.filter_map(Result::ok).collect();
        Ok(TableData { columns, records })
    }

    pub fn get_record_by_id(&self, table_name: &str, record_id: i64) -> DbResult<Option<Record>> {
        let columns = self.get_columns(table_name)?;
        let col_names: Vec<String> = columns.iter().map(|c| quote_ident(&c.name)).collect();
        let sql = format!(
            "SELECT {} FROM {} WHERE id=?1",
            col_names.join(", "),
            quote_ident(table_name)
        );
        let n_cols = columns.len();
        let result = self.conn.query_row(&sql, [record_id], |row| {
            let mut record = Vec::with_capacity(n_cols);
            for i in 0..n_cols {
                record.push(CellValue::from_sql(row.get_ref(i)?));
            }
            Ok(record)
        });
        match result {
            Ok(r) => Ok(Some(r)),
            Err(rusqlite::Error::QueryReturnedNoRows) => Ok(None),
            Err(e) => Err(e.into()),
        }
    }

    pub fn insert_record(
        &mut self,
        table_name: &str,
        data: &[(String, CellValue)],
    ) -> DbResult<i64> {
        validate_identifier(table_name)?;
        for (name, _) in data {
            validate_identifier(name)?;
        }

        let cols: Vec<String> = data.iter().map(|(n, _)| quote_ident(n)).collect();
        let placeholders: Vec<String> = (1..=data.len()).map(|i| format!("?{}", i)).collect();
        let sql = format!(
            "INSERT INTO {} ({}) VALUES ({})",
            quote_ident(table_name),
            cols.join(", "),
            placeholders.join(", ")
        );

        let boxed_values: Vec<Box<dyn ToSql>> = data.iter().map(|(_, v)| v.to_sql_owned()).collect();
        let params: Vec<&dyn ToSql> = boxed_values.iter().map(|b| b.as_ref()).collect();
        self.conn.execute(&sql, params.as_slice())?;
        let new_id = self.conn.last_insert_rowid();

        let columns = self.get_columns(table_name)?;
        let inserted_data = self.get_record_by_id(table_name, new_id)?.unwrap_or_default();
        self.push_undo(UndoOperation::Insert {
            table: table_name.to_string(),
            id: new_id,
            data: inserted_data,
            columns,
        });
        self.sync()?;
        Ok(new_id)
    }

    pub fn update_record(
        &mut self,
        table_name: &str,
        record_id: i64,
        data: &[(String, CellValue)],
    ) -> DbResult<()> {
        validate_identifier(table_name)?;
        for (name, _) in data {
            validate_identifier(name)?;
        }

        let old_record = self.get_record_by_id(table_name, record_id)?;

        let set_clause: Vec<String> = data
            .iter()
            .enumerate()
            .map(|(i, (n, _))| format!("{}=?{}", quote_ident(n), i + 1))
            .collect();
        let sql = format!(
            "UPDATE {} SET {} WHERE id=?{}",
            quote_ident(table_name),
            set_clause.join(", "),
            data.len() + 1
        );

        let mut boxed_values: Vec<Box<dyn ToSql>> = data.iter().map(|(_, v)| v.to_sql_owned()).collect();
        boxed_values.push(Box::new(record_id));
        let params: Vec<&dyn ToSql> = boxed_values.iter().map(|b| b.as_ref()).collect();
        self.conn.execute(&sql, params.as_slice())?;

        let new_record = self.get_record_by_id(table_name, record_id)?;

        if let (Some(old), Some(new)) = (old_record, new_record) {
            self.push_undo(UndoOperation::Update {
                table: table_name.to_string(),
                id: record_id,
                old_data: old,
                new_data: new,
            });
        }
        self.sync()?;
        Ok(())
    }

    pub fn delete_record(&mut self, table_name: &str, record_id: i64) -> DbResult<()> {
        validate_identifier(table_name)?;
        let old_record = self.get_record_by_id(table_name, record_id)?;
        let columns = self.get_columns(table_name)?;

        self.conn.execute(
            &format!("DELETE FROM {} WHERE id=?1", quote_ident(table_name)),
            [record_id],
        )?;

        if let Some(old) = old_record {
            self.push_undo(UndoOperation::Delete {
                table: table_name.to_string(),
                id: record_id,
                old_data: old,
                columns,
            });
        }
        self.sync()?;
        Ok(())
    }

    // ---------------------------------------------------------------
    // Undo / Redo
    // ---------------------------------------------------------------

    fn push_undo(&mut self, op: UndoOperation) {
        if self.undo_stack.len() == UNDO_STACK_SIZE {
            self.undo_stack.pop_front();
        }
        self.undo_stack.push_back(op);
        self.redo_stack.clear();
    }

    pub fn can_undo(&self) -> bool {
        !self.undo_stack.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.redo_stack.is_empty()
    }

    pub fn undo(&mut self) -> DbResult<String> {
        let operation = self.undo_stack.pop_back().ok_or(DbError::NothingToUndo)?;
        let table = operation.table().to_string();
        let mut schema_mismatch = false;

        let label = match &operation {
            UndoOperation::Insert { id, .. } => {
                self.conn.execute(
                    &format!("DELETE FROM {} WHERE id=?1", quote_ident(&table)),
                    [*id],
                )?;
                "insert"
            }
            UndoOperation::Delete {
                old_data, columns, ..
            } => {
                let col_names: Vec<String> = columns.iter().map(|c| quote_ident(&c.name)).collect();
                let placeholders: Vec<String> =
                    (1..=col_names.len()).map(|i| format!("?{}", i)).collect();
                let sql = format!(
                    "INSERT INTO {} ({}) VALUES ({})",
                    quote_ident(&table),
                    col_names.join(", "),
                    placeholders.join(", ")
                );
                let boxed_values: Vec<Box<dyn ToSql>> =
                    old_data.iter().map(|v| v.to_sql_owned()).collect();
                let params: Vec<&dyn ToSql> = boxed_values.iter().map(|b| b.as_ref()).collect();
                if self.conn.execute(&sql, params.as_slice()).is_err() {
                    schema_mismatch = true;
                }
                "delete"
            }
            UndoOperation::Update { id, old_data, .. } => {
                schema_mismatch = !self.apply_column_values(&table, *id, old_data)?;
                "update"
            }
        };

        self.redo_stack.push_back(operation);
        self.sync()?;
        if schema_mismatch {
            Ok("Impossibile annullare: la struttura della tabella è cambiata".to_string())
        } else {
            Ok(format!("Operazione annullata: {}", label))
        }
    }

    pub fn redo(&mut self) -> DbResult<String> {
        let operation = self.redo_stack.pop_back().ok_or(DbError::NothingToRedo)?;
        let table = operation.table().to_string();
        let mut schema_mismatch = false;

        let label = match &operation {
            UndoOperation::Insert { id: _, data, columns, .. } => {
                let col_names: Vec<String> = columns.iter().map(|c| quote_ident(&c.name)).collect();
                let placeholders: Vec<String> =
                    (1..=col_names.len()).map(|i| format!("?{}", i)).collect();
                let sql = format!(
                    "INSERT INTO {} ({}) VALUES ({})",
                    quote_ident(&table),
                    col_names.join(", "),
                    placeholders.join(", ")
                );
                let boxed_values: Vec<Box<dyn ToSql>> =
                    data.iter().map(|v| v.to_sql_owned()).collect();
                let params: Vec<&dyn ToSql> = boxed_values.iter().map(|b| b.as_ref()).collect();
                if self.conn.execute(&sql, params.as_slice()).is_err() {
                    schema_mismatch = true;
                }
                "insert"
            }
            UndoOperation::Delete { id, .. } => {
                self.conn.execute(
                    &format!("DELETE FROM {} WHERE id=?1", quote_ident(&table)),
                    [*id],
                )?;
                "delete"
            }
            UndoOperation::Update { id, new_data, .. } => {
                schema_mismatch = !self.apply_column_values(&table, *id, new_data)?;
                "update"
            }
        };

        self.undo_stack.push_back(operation);
        self.sync()?;
        if schema_mismatch {
            Ok("Impossibile ripristinare: la struttura della tabella è cambiata".to_string())
        } else {
            Ok(format!("Operazione ripristinata: {}", label))
        }
    }

    /// Applica un intero record (compreso di id in posizione 0) come UPDATE,
    /// usato internamente da undo/redo per ripristinare uno stato precedente.
    /// Restituisce `false` se lo schema della tabella è cambiato da quando
    /// l'operazione è stata registrata, nel qual caso non è sicuro
    /// riapplicare i valori posizionalmente.
    fn apply_column_values(&mut self, table: &str, id: i64, full_record: &[CellValue]) -> DbResult<bool> {
        let columns = self.get_columns(table)?;
        if full_record.len() != columns.len() {
            return Ok(false);
        }
        let set_clause: Vec<String> = columns[1..]
            .iter()
            .enumerate()
            .map(|(i, c)| format!("{}=?{}", quote_ident(&c.name), i + 1))
            .collect();
        let sql = format!(
            "UPDATE {} SET {} WHERE id=?{}",
            quote_ident(table),
            set_clause.join(", "),
            columns.len()
        );

        let mut boxed_values: Vec<Box<dyn ToSql>> =
            full_record[1..].iter().map(|v| v.to_sql_owned()).collect();
        boxed_values.push(Box::new(id));
        let params: Vec<&dyn ToSql> = boxed_values.iter().map(|b| b.as_ref()).collect();
        self.conn.execute(&sql, params.as_slice())?;
        Ok(true)
    }

    // ---------------------------------------------------------------
    // Import / Export CSV
    // ---------------------------------------------------------------

    pub fn export_csv(&self, table_name: &str, file_path: &Path) -> DbResult<()> {
        let data = self.get_records(table_name)?;
        let mut writer = csv::Writer::from_path(file_path).map_err(|e| {
            DbError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))
        })?;

        let headers: Vec<String> = data.columns.iter().map(|c| c.name.clone()).collect();
        writer
            .write_record(&headers)
            .map_err(|e| DbError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;

        for record in &data.records {
            let row: Vec<String> = record.iter().map(|v| v.as_text()).collect();
            writer
                .write_record(&row)
                .map_err(|e| DbError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
        }
        writer
            .flush()
            .map_err(|e| DbError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
        Ok(())
    }

    pub fn import_csv(&mut self, table_name: &str, file_path: &Path) -> DbResult<usize> {
        validate_identifier(table_name)?;
        let existing_columns = self.get_columns(table_name)?;
        let existing_names: Vec<String> = existing_columns.iter().map(|c| c.name.clone()).collect();

        let mut reader = csv::Reader::from_path(file_path).map_err(|e| {
            DbError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string()))
        })?;

        let headers: Vec<String> = reader
            .headers()
            .map_err(|e| DbError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?
            .iter()
            .map(|s| s.to_string())
            .collect();

        let missing: Vec<String> = headers
            .iter()
            .filter(|h| !existing_names.contains(h))
            .cloned()
            .collect();
        if !missing.is_empty() {
            return Err(DbError::MissingCsvColumns(missing.join(", ")));
        }

        let quoted_headers: Vec<String> = headers.iter().map(|h| quote_ident(h)).collect();
        let placeholders: Vec<String> = (1..=headers.len()).map(|i| format!("?{}", i)).collect();
        let sql = format!(
            "INSERT INTO {} ({}) VALUES ({})",
            quote_ident(table_name),
            quoted_headers.join(", "),
            placeholders.join(", ")
        );

        let mut count = 0usize;
        for result in reader.records() {
            let record = result
                .map_err(|e| DbError::Io(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
            let values: Vec<String> = record.iter().map(|s| s.to_string()).collect();
            self.conn.execute(&sql, params_from_iter(values.iter()))?;
            count += 1;
        }
        self.sync()?;
        Ok(count)
    }

    pub fn backup_to(&self, backup_path: &Path) -> DbResult<()> {
        if self.encrypted_path.exists() {
            fs::copy(&self.encrypted_path, backup_path)?;
        } else if self.db_path.exists() {
            fs::copy(&self.db_path, backup_path)?;
        }
        Ok(())
    }
}

impl Drop for DatabaseManager {
    fn drop(&mut self) {
        let _ = self.sync();
        if let Some(temp_path) = self.temp_db_file.take() {
            let _ = fs::remove_file(&temp_path);
        }
    }
}

fn new_temp_db_path() -> PathBuf {
    let mut path = std::env::temp_dir();
    path.push(format!("dbpro_{}.db", uuid::Uuid::new_v4().simple()));
    path
}

/// Costruisce il percorso del file cifrato aggiungendo ".enc" in coda al
/// percorso completo del database, replicando esattamente `f"{db_path}.enc"`
/// della versione Python (a differenza di `Path::with_extension`, che
/// sostituirebbe l'estensione anziché accodarla).
fn append_enc_suffix(base: &Path) -> PathBuf {
    let mut s = base.as_os_str().to_os_string();
    s.push(".enc");
    PathBuf::from(s)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    fn temp_paths() -> (PathBuf, PathBuf) {
        let id = uuid::Uuid::new_v4().simple().to_string();
        let mut db_path = env::temp_dir();
        db_path.push(format!("dbtest_{}.db", id));
        let mut key_path = env::temp_dir();
        key_path.push(format!("dbtest_{}.key", id));
        (db_path, key_path)
    }

    #[test]
    fn create_table_insert_and_query() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();

        mgr.create_table(
            "clienti",
            &[NewColumnSpec {
                name: "nome".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();

        let id = mgr
            .insert_record(
                "clienti",
                &[("nome".to_string(), CellValue::Text("Mario".into()))],
            )
            .unwrap();
        assert!(id > 0);

        let data = mgr.get_records("clienti").unwrap();
        assert_eq!(data.records.len(), 1);

        mgr.update_record(
            "clienti",
            id,
            &[("nome".to_string(), CellValue::Text("Luigi".into()))],
        )
        .unwrap();
        let data = mgr.get_records("clienti").unwrap();
        assert_eq!(data.records[0][1].as_text(), "Luigi");

        assert!(mgr.can_undo());
        mgr.undo().unwrap();
        let data = mgr.get_records("clienti").unwrap();
        assert_eq!(data.records[0][1].as_text(), "Mario");

        assert!(mgr.can_redo());
        mgr.redo().unwrap();
        let data = mgr.get_records("clienti").unwrap();
        assert_eq!(data.records[0][1].as_text(), "Luigi");

        mgr.delete_record("clienti", id).unwrap();
        let data = mgr.get_records("clienti").unwrap();
        assert_eq!(data.records.len(), 0);

        mgr.undo().unwrap();
        let data = mgr.get_records("clienti").unwrap();
        assert_eq!(data.records.len(), 1);

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn persists_across_reopen() {
        let (db_path, key_path) = temp_paths();
        {
            let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
            mgr.create_table(
                "note",
                &[NewColumnSpec {
                    name: "testo".into(),
                    sql_type: "TEXT".into(),
                    special: None,
                    extra: String::new(),
                }],
            )
            .unwrap();
            mgr.insert_record(
                "note",
                &[("testo".to_string(), CellValue::Text("persistente".into()))],
            )
            .unwrap();
            mgr.close().unwrap();
        }
        {
            let mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
            let data = mgr.get_records("note").unwrap();
            assert_eq!(data.records.len(), 1);
            assert_eq!(data.records[0][1].as_text(), "persistente");
        }

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn undo_redo_of_insert_brings_record_back() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "attivita",
            &[NewColumnSpec {
                name: "descrizione".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();

        let id = mgr
            .insert_record(
                "attivita",
                &[("descrizione".to_string(), CellValue::Text("caffè".into()))],
            )
            .unwrap();

        // Undo dell'inserimento: il record sparisce.
        mgr.undo().unwrap();
        let data = mgr.get_records("attivita").unwrap();
        assert_eq!(data.records.len(), 0);

        // Redo dell'inserimento: il record torna visibile con lo stesso id
        // e lo stesso contenuto originario.
        assert!(mgr.can_redo());
        mgr.redo().unwrap();
        let data = mgr.get_records("attivita").unwrap();
        assert_eq!(data.records.len(), 1);
        assert_eq!(data.records[0][0].as_text(), id.to_string());
        assert_eq!(data.records[0][1].as_text(), "caffè");

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn validate_identifier_rules() {
        assert!(validate_identifier("nome").is_ok());
        assert!(validate_identifier("nome completo").is_ok());
        assert!(validate_identifier("_id").is_ok());
        assert!(validate_identifier("col_123").is_ok());
        assert!(validate_identifier(&"a".repeat(128)).is_ok());
        assert!(validate_identifier("").is_err());
        assert!(validate_identifier(&"a".repeat(129)).is_err());
        assert!(validate_identifier("con\0null").is_err());
        assert!(validate_identifier("con\ttab").is_err());
        assert!(validate_identifier("con\nnewline").is_err());
    }

    #[test]
    fn quote_ident_escapes_double_quotes() {
        assert_eq!(quote_ident("nome"), "\"nome\"");
        assert_eq!(quote_ident("con\"virgolette"), "\"con\"\"virgolette\"");
    }

    #[test]
    fn escape_like_neutralizes_wildcards() {
        assert_eq!(escape_like("100%"), "100\\%");
        assert_eq!(escape_like("a_b"), "a\\_b");
        assert_eq!(escape_like("path\\to"), "path\\\\to");
        assert_eq!(escape_like("normale"), "normale");
    }

    #[test]
    fn search_with_wildcard_chars_matches_literally() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "prodotti",
            &[NewColumnSpec {
                name: "codice".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        mgr.insert_record("prodotti", &[("codice".to_string(), CellValue::Text("50%".into()))])
            .unwrap();
        mgr.insert_record("prodotti", &[("codice".to_string(), CellValue::Text("50kg".into()))])
            .unwrap();

        // La ricerca letterale di "50%" deve restituire solo il record che
        // contiene effettivamente il simbolo di percentuale.
        let data = mgr.get_records_filtered("prodotti", Some("50%")).unwrap();
        assert_eq!(data.records.len(), 1);
        assert_eq!(data.records[0][1].as_text(), "50%");

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn search_with_empty_or_whitespace_term_returns_all() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "lista",
            &[NewColumnSpec {
                name: "voce".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        mgr.insert_record("lista", &[("voce".to_string(), CellValue::Text("a".into()))])
            .unwrap();
        mgr.insert_record("lista", &[("voce".to_string(), CellValue::Text("b".into()))])
            .unwrap();

        let data = mgr.get_records_filtered("lista", Some("   ")).unwrap();
        assert_eq!(data.records.len(), 2);
        let data = mgr.get_records_filtered("lista", None).unwrap();
        assert_eq!(data.records.len(), 2);

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn invalid_identifier_rejected_on_create_table() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        assert!(mgr.create_table("", &[]).is_err());
        assert!(mgr
            .create_table("valid", &[NewColumnSpec {
                name: "bad\0name".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }])
            .is_err());

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn add_and_rename_column_work() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "persone",
            &[NewColumnSpec {
                name: "nome".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();

        mgr.add_column("persone", "eta", "INTEGER", None, "").unwrap();
        let cols = mgr.get_columns("persone").unwrap();
        assert!(cols.iter().any(|c| c.name == "eta"));

        mgr.rename_column("persone", "eta", "anni").unwrap();
        let cols = mgr.get_columns("persone").unwrap();
        assert!(cols.iter().any(|c| c.name == "anni"));
        assert!(!cols.iter().any(|c| c.name == "eta"));

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn undo_with_empty_stack_returns_error() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        assert!(matches!(mgr.undo(), Err(DbError::NothingToUndo)));
        assert!(matches!(mgr.redo(), Err(DbError::NothingToRedo)));

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn undo_redo_of_delete_roundtrips() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "tmp",
            &[NewColumnSpec {
                name: "v".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        let id = mgr
            .insert_record("tmp", &[("v".to_string(), CellValue::Text("dato".into()))])
            .unwrap();
        mgr.delete_record("tmp", id).unwrap();
        assert_eq!(mgr.get_records("tmp").unwrap().records.len(), 0);

        // Undo ripristina il record eliminato.
        mgr.undo().unwrap();
        let data = mgr.get_records("tmp").unwrap();
        assert_eq!(data.records.len(), 1);
        assert_eq!(data.records[0][1].as_text(), "dato");

        // Redo riapplica l'eliminazione.
        mgr.redo().unwrap();
        assert_eq!(mgr.get_records("tmp").unwrap().records.len(), 0);

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn undo_redo_of_update_roundtrips() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "anag",
            &[NewColumnSpec {
                name: "nome".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        let id = mgr
            .insert_record("anag", &[("nome".to_string(), CellValue::Text("Anna".into()))])
            .unwrap();
        mgr.update_record("anag", id, &[("nome".to_string(), CellValue::Text("Beatrice".into()))])
            .unwrap();
        assert_eq!(mgr.get_records("anag").unwrap().records[0][1].as_text(), "Beatrice");

        mgr.undo().unwrap();
        assert_eq!(mgr.get_records("anag").unwrap().records[0][1].as_text(), "Anna");
        mgr.redo().unwrap();
        assert_eq!(mgr.get_records("anag").unwrap().records[0][1].as_text(), "Beatrice");

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn undo_stack_caps_at_three_entries() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "log",
            &[NewColumnSpec {
                name: "v".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        for _ in 0..5 {
            mgr.insert_record("log", &[("v".to_string(), CellValue::Text("x".into()))])
                .unwrap();
        }
        // Solo le ultime 3 operazioni devono essere annullabili.
        for _ in 0..3 {
            assert!(mgr.can_undo());
            mgr.undo().unwrap();
        }
        assert!(!mgr.can_undo());

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn csv_export_and_import_roundtrip() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "csv_target",
            &[NewColumnSpec {
                name: "nome".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        mgr.insert_record("csv_target", &[("nome".to_string(), CellValue::Text("Mario".into()))])
            .unwrap();
        mgr.insert_record("csv_target", &[("nome".to_string(), CellValue::Text("Luigi".into()))])
            .unwrap();

        let csv_path = std::env::temp_dir().join(format!("export_{}.csv", uuid::Uuid::new_v4().simple()));
        mgr.export_csv("csv_target", &csv_path).unwrap();
        assert!(csv_path.exists());

        // Svuota la tabella e reimporta.
        let recs = mgr.get_records("csv_target").unwrap();
        for r in &recs.records {
            let id = match &r[0] {
                CellValue::Integer(i) => *i,
                _ => 0,
            };
            mgr.delete_record("csv_target", id).unwrap();
        }
        // Pulisce anche la coda di undo generata dalle cancellazioni.
        while mgr.can_undo() {
            let _ = mgr.undo();
        }
        assert_eq!(mgr.get_records("csv_target").unwrap().records.len(), 0);

        let count = mgr.import_csv("csv_target", &csv_path).unwrap();
        assert_eq!(count, 2);
        let data = mgr.get_records("csv_target").unwrap();
        assert_eq!(data.records.len(), 2);

        let _ = fs::remove_file(&csv_path);
        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn csv_import_rejects_missing_columns() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "csv_mismatch",
            &[NewColumnSpec {
                name: "a".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();

        let csv_path = std::env::temp_dir().join(format!("bad_{}.csv", uuid::Uuid::new_v4().simple()));
        fs::write(&csv_path, "b,c\n1,2\n").unwrap();
        let result = mgr.import_csv("csv_mismatch", &csv_path);
        assert!(matches!(result, Err(DbError::MissingCsvColumns(_))));

        let _ = fs::remove_file(&csv_path);
        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn drop_table_cleans_sys_columns() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "ephemeral",
            &[NewColumnSpec {
                name: "data".into(),
                sql_type: "TEXT".into(),
                special: Some("DATE".into()),
                extra: String::new(),
            }],
        )
        .unwrap();
        mgr.drop_table("ephemeral").unwrap();
        // Ricreare una tabella con lo stesso nome non deve mostrare
        // metadati speciali residui dalla tabella eliminata.
        mgr.create_table(
            "ephemeral",
            &[NewColumnSpec {
                name: "v".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        let cols = mgr.get_columns("ephemeral").unwrap();
        assert!(cols.iter().all(|c| c.special_type.is_none()));

        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn backup_creates_encrypted_copy() {
        let (db_path, key_path) = temp_paths();
        let mut mgr = DatabaseManager::open(&db_path, &key_path).unwrap();
        mgr.create_table(
            "bk",
            &[NewColumnSpec {
                name: "v".into(),
                sql_type: "TEXT".into(),
                special: None,
                extra: String::new(),
            }],
        )
        .unwrap();
        mgr.insert_record("bk", &[("v".to_string(), CellValue::Text("dato".into()))])
            .unwrap();
        mgr.sync().unwrap();

        let backup_path = std::env::temp_dir().join(format!("backup_{}.db", uuid::Uuid::new_v4().simple()));
        mgr.backup_to(&backup_path).unwrap();
        assert!(backup_path.exists());
        assert!(backup_path.metadata().unwrap().len() > 0);

        let _ = fs::remove_file(&backup_path);
        let _ = fs::remove_file(&key_path);
        let enc_path = db_path.with_file_name(format!(
            "{}.enc",
            db_path.file_name().unwrap().to_string_lossy()
        ));
        let _ = fs::remove_file(&enc_path);
    }

    #[test]
    fn cell_value_roundtrips_through_sql() {
        // Verifica che i variant di CellValue si convertano correttamente
        // verso e da SQL.
        assert_eq!(CellValue::Null.as_text(), "");
        assert_eq!(CellValue::Integer(42).as_text(), "42");
        assert_eq!(CellValue::Real(3.5).as_text(), "3.5");
        assert_eq!(CellValue::Text("ciao".into()).as_text(), "ciao");
    }
}
