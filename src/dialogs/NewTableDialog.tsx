import { useState } from "react";
import { Modal } from "../components/Modal";
import type { NewColumnKind } from "../lib/types";

interface NewTableDialogProps {
  existingTables: string[];
  onCancel: () => void;
  onConfirm: (tableName: string, columns: { name: string; kind: NewColumnKind }[]) => void;
}

interface DraftColumn {
  id: number;
  name: string;
  kind: NewColumnKind;
}

let draftCounter = 0;
function nextDraftId(): number {
  draftCounter += 1;
  return draftCounter;
}

const COLUMN_KINDS: { value: NewColumnKind; label: string }[] = [
  { value: "TESTO", label: "Testo" },
  { value: "DATA", label: "Data" },
  { value: "FILE", label: "File allegato" },
];

export function NewTableDialog({ existingTables, onCancel, onConfirm }: NewTableDialogProps) {
  const [tableName, setTableName] = useState("");
  const [columns, setColumns] = useState<DraftColumn[]>([
    { id: nextDraftId(), name: "", kind: "TESTO" },
  ]);
  const [error, setError] = useState("");

  function addColumn() {
    setColumns((current) => [...current, { id: nextDraftId(), name: "", kind: "TESTO" }]);
  }

  function removeColumn(id: number) {
    setColumns((current) => current.filter((c) => c.id !== id));
  }

  function updateColumn(id: number, patch: Partial<DraftColumn>) {
    setColumns((current) => current.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function handleConfirm() {
    const trimmedName = tableName.trim();
    if (!trimmedName) {
      setError("Il nome della tabella è obbligatorio");
      return;
    }
    if (existingTables.some((t) => t.toLowerCase() === trimmedName.toLowerCase())) {
      setError("Esiste già una tabella con questo nome");
      return;
    }
    const validColumns = columns
      .map((c) => ({ name: c.name.trim(), kind: c.kind }))
      .filter((c) => c.name.length > 0);
    if (validColumns.length === 0) {
      setError("Aggiungi almeno una colonna");
      return;
    }
    const names = validColumns.map((c) => c.name.toLowerCase());
    if (new Set(names).size !== names.length) {
      setError("I nomi delle colonne devono essere univoci");
      return;
    }
    onConfirm(trimmedName, validColumns);
  }

  return (
    <Modal
      title="Nuova tabella"
      onClose={onCancel}
      width={480}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Annulla
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm}>
            Crea tabella
          </button>
        </>
      }
    >
      <div className="field">
        <label className="field-label" htmlFor="new-table-name">
          Nome tabella
        </label>
        <input
          id="new-table-name"
          type="text"
          autoFocus
          value={tableName}
          onChange={(e) => {
            setTableName(e.target.value);
            setError("");
          }}
          placeholder="Ad esempio: Clienti"
        />
      </div>

      <div className="field">
        <span className="field-label">Colonne</span>
        <div className="column-draft-list">
          {columns.map((col) => (
            <div key={col.id} className="column-draft-row">
              <input
                type="text"
                value={col.name}
                onChange={(e) => updateColumn(col.id, { name: e.target.value })}
                placeholder="Nome colonna"
              />
              <select value={col.kind} onChange={(e) => updateColumn(col.id, { kind: e.target.value as NewColumnKind })}>
                {COLUMN_KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn-ghost btn-icon"
                onClick={() => removeColumn(col.id)}
                disabled={columns.length === 1}
                aria-label="Rimuovi colonna"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
          ))}
        </div>
        <button type="button" className="btn-secondary column-draft-add" onClick={addColumn}>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Aggiungi colonna
        </button>
      </div>

      {error && <p className="field-error">{error}</p>}
    </Modal>
  );
}
