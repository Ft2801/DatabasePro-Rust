/**
 * Layer di accesso ai comandi Tauri. Centralizza tutte le chiamate
 * invoke() così che i componenti React non debbano conoscere i nomi dei
 * comandi Rust né gestire direttamente la serializzazione.
 */
import { invoke } from "@tauri-apps/api/core";
import type { CellValue, ColumnInfo, NewColumnKind, StoredFile, TableData } from "./types";

// ---------------------------------------------------------------------
// Autenticazione
// ---------------------------------------------------------------------

export async function authLogin(password: string): Promise<boolean> {
  return invoke<boolean>("auth_login", { password });
}

export async function authChangePassword(
  currentPassword: string,
  newPassword: string,
): Promise<void> {
  await invoke("auth_change_password", {
    currentPassword,
    newPassword,
  });
}

// ---------------------------------------------------------------------
// Ciclo di vita database
// ---------------------------------------------------------------------

export async function dbOpen(): Promise<void> {
  await invoke("db_open");
}

export async function dbSync(): Promise<void> {
  await invoke("db_sync");
}

export async function dbBackup(): Promise<string> {
  return invoke<string>("db_backup");
}

// ---------------------------------------------------------------------
// Tabelle
// ---------------------------------------------------------------------

export async function getTables(): Promise<string[]> {
  return invoke<string[]>("get_tables");
}

export interface ColumnSpecInput {
  name: string;
  col_type: NewColumnKind;
}

export async function createTable(tableName: string, columns: ColumnSpecInput[]): Promise<void> {
  await invoke("create_table", { tableName, columns });
}

export async function dropTable(tableName: string): Promise<void> {
  await invoke("drop_table", { tableName });
}

// ---------------------------------------------------------------------
// Colonne
// ---------------------------------------------------------------------

export async function getColumns(tableName: string): Promise<ColumnInfo[]> {
  return invoke<ColumnInfo[]>("get_columns", { tableName });
}

export async function addColumn(
  tableName: string,
  colName: string,
  colType: NewColumnKind,
): Promise<void> {
  await invoke("add_column", { tableName, colName, colType });
}

export async function renameColumn(
  tableName: string,
  oldName: string,
  newName: string,
): Promise<void> {
  await invoke("rename_column", { tableName, oldName, newName });
}

// ---------------------------------------------------------------------
// Record
// ---------------------------------------------------------------------

export async function getRecords(tableName: string, search?: string): Promise<TableData> {
  return invoke<TableData>("get_records", { tableName, search: search || null });
}

export async function insertRecord(
  tableName: string,
  data: globalThis.Record<string, CellValue>,
): Promise<number> {
  return invoke<number>("insert_record", { tableName, data });
}

export async function updateRecord(
  tableName: string,
  recordId: number,
  data: globalThis.Record<string, CellValue>,
): Promise<void> {
  await invoke("update_record", { tableName, recordId, data });
}

export async function deleteRecord(tableName: string, recordId: number): Promise<void> {
  await invoke("delete_record", { tableName, recordId });
}

// ---------------------------------------------------------------------
// Undo / Redo
// ---------------------------------------------------------------------

export async function canUndo(): Promise<boolean> {
  return invoke<boolean>("can_undo");
}

export async function canRedo(): Promise<boolean> {
  return invoke<boolean>("can_redo");
}

export async function performUndo(): Promise<string> {
  return invoke<string>("perform_undo");
}

export async function performRedo(): Promise<string> {
  return invoke<string>("perform_redo");
}

// ---------------------------------------------------------------------
// Import / Export CSV
// ---------------------------------------------------------------------

export async function exportCsv(tableName: string, filePath: string): Promise<void> {
  await invoke("export_csv", { tableName, filePath });
}

export async function importCsv(tableName: string, filePath: string): Promise<number> {
  return invoke<number>("import_csv", { tableName, filePath });
}

// ---------------------------------------------------------------------
// Allegati
// ---------------------------------------------------------------------

export async function storeAttachment(fileName: string, data: Uint8Array): Promise<StoredFile> {
  return invoke<StoredFile>("store_attachment", { fileName, data: Array.from(data) });
}

export async function readAttachment(storedName: string): Promise<Uint8Array> {
  const bytes = await invoke<number[]>("read_attachment", { storedName });
  return new Uint8Array(bytes);
}

export async function openAttachment(storedName: string, originalName: string): Promise<void> {
  await invoke("open_attachment", { storedName, originalName });
}

export async function deleteAttachment(storedName: string): Promise<boolean> {
  return invoke<boolean>("delete_attachment", { storedName });
}

/**
 * Legge un file dal percorso assoluto scelto dall'utente tramite il
 * selettore nativo. Usa un comando Rust dedicato invece dell'API del
 * plugin fs per poter leggere file ovunque nel filesystem, non solo
 * nelle directory coperte dallo scope statico delle capabilities.
 */
export async function readLocalFile(path: string): Promise<Uint8Array> {
  const bytes = await invoke<number[]>("read_local_file", { path });
  return new Uint8Array(bytes);
}

// ---------------------------------------------------------------------
// Configurazione
// ---------------------------------------------------------------------

export async function configGet<T>(key: string): Promise<T | null> {
  return invoke<T | null>("config_get", { key });
}

export async function configSet<T>(key: string, value: T): Promise<void> {
  await invoke("config_set", { key, value });
}

export async function appDataDir(): Promise<string> {
  return invoke<string>("app_data_dir");
}

export async function appVersion(): Promise<string> {
  return invoke<string>("app_version");
}
