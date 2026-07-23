import { useState } from "react";
import type { ColumnInfo, Record as DbRecord } from "../lib/types";
import { desanitizeText } from "../lib/validators";
import { displayFileNames } from "../lib/fileHelpers";

interface DataGridProps {
  columns: ColumnInfo[];
  records: DbRecord[];
  onEditRecord: (record: DbRecord) => void;
  onDeleteRecord: (recordId: number) => void;
  onOpenFileColumn: (record: DbRecord, columnIndex: number) => void;
  onRenameColumn: (oldName: string, newName: string) => void;
}

function formatCellValue(value: string | number | null, column: ColumnInfo): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (column.special_type === "FILE") {
    return displayFileNames(text) || "";
  }
  return desanitizeText(text);
}

export function DataGrid({
  columns,
  records,
  onEditRecord,
  onDeleteRecord,
  onOpenFileColumn,
  onRenameColumn,
}: DataGridProps) {
  const dataColumns = columns.filter((c) => c.name !== "id");
  const [editingColumn, setEditingColumn] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");

  function startRename(colName: string) {
    setEditingColumn(colName);
    setEditingValue(colName);
  }

  function commitRename() {
    const trimmed = editingValue.trim();
    if (editingColumn && trimmed && trimmed !== editingColumn) {
      onRenameColumn(editingColumn, trimmed);
    }
    setEditingColumn(null);
  }

  if (records.length === 0) {
    return (
      <div className="empty-state">
        <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M3 9h18M9 9v11" />
        </svg>
        <h3>Nessun record</h3>
        <p>Questa tabella non contiene ancora dati. Aggiungi il primo record per iniziare.</p>
      </div>
    );
  }

  return (
    <div className="data-grid-wrapper">
      <table className="data-grid">
        <thead>
          <tr>
            <th className="col-id">ID</th>
            {dataColumns.map((col) =>
              editingColumn === col.name ? (
                <th key={col.name} className="col-renaming">
                  <input
                    type="text"
                    autoFocus
                    value={editingValue}
                    onChange={(e) => setEditingValue(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        commitRename();
                      } else if (e.key === "Escape") {
                        setEditingColumn(null);
                      }
                    }}
                  />
                </th>
              ) : (
                <th key={col.name} onDoubleClick={() => startRename(col.name)} title="Doppio clic per rinominare">
                  {col.name}
                  {col.special_type && <span className="col-type-tag">{col.special_type}</span>}
                </th>
              ),
            )}
            <th className="col-actions" aria-label="Azioni" />
          </tr>
        </thead>
        <tbody>
          {records.map((record) => {
            const idValue = record[0];
            const recordId = typeof idValue === "number" ? idValue : Number(idValue);
            return (
              <tr key={recordId}>
                <td className="col-id">{recordId}</td>
                {dataColumns.map((col) => {
                  const colIndex = columns.findIndex((c) => c.name === col.name);
                  const rawValue = record[colIndex] ?? null;
                  const isFile = col.special_type === "FILE";
                  const hasFile = isFile && rawValue !== null && String(rawValue).trim() !== "";
                  return (
                    <td key={col.name}>
                      {isFile ? (
                        hasFile ? (
                          <button
                            type="button"
                            className="cell-file-link"
                            onClick={() => onOpenFileColumn(record, colIndex)}
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
                              <path d="M13 2v7h7" />
                            </svg>
                            {formatCellValue(rawValue, col)}
                          </button>
                        ) : (
                          <span className="cell-empty">—</span>
                        )
                      ) : (
                        <span className="cell-text">{formatCellValue(rawValue, col) || <span className="cell-empty">—</span>}</span>
                      )}
                    </td>
                  );
                })}
                <td className="col-actions">
                  <div className="row-actions">
                    <button type="button" className="btn-ghost btn-icon" onClick={() => onEditRecord(record)} title="Modifica">
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M12 20h9" />
                        <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
                      </svg>
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-icon row-action-delete"
                      onClick={() => onDeleteRecord(recordId)}
                      title="Elimina"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6h16z" />
                      </svg>
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
