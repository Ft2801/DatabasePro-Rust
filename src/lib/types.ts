/**
 * Tipi condivisi tra i vari componenti dell'applicazione. Rispecchiano
 * fedelmente le strutture dati esposte dai comandi Tauri lato Rust.
 */

export type SpecialColumnType = "DATE" | "FILE" | null;

export interface ColumnInfo {
  cid: number;
  name: string;
  col_type: string;
  not_null: boolean;
  default_value: string | null;
  is_pk: boolean;
  special_type: SpecialColumnType;
  extra_info: string | null;
}

export type CellValue = string | number | null;

export type Record = CellValue[];

export interface TableData {
  columns: ColumnInfo[];
  records: Record[];
}

export type NewColumnKind = "TESTO" | "DATA" | "FILE";

export interface NewColumnDraft {
  name: string;
  kind: NewColumnKind;
}

export interface AttachedFile {
  original_name: string;
  stored_name: string;
}

export interface StoredFile {
  original_name: string;
  stored_name: string;
}

export interface ToastMessage {
  id: string;
  kind: "success" | "error" | "info";
  text: string;
}
