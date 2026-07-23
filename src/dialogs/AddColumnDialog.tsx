import { useState } from "react";
import { Modal } from "../components/Modal";
import type { ColumnInfo, NewColumnKind } from "../lib/types";

interface AddColumnDialogProps {
  existingColumns: ColumnInfo[];
  onCancel: () => void;
  onConfirm: (name: string, kind: NewColumnKind) => void;
}

const COLUMN_KINDS: { value: NewColumnKind; label: string; description: string }[] = [
  { value: "TESTO", label: "Testo", description: "Testo libero, numeri o valori generici" },
  { value: "DATA", label: "Data", description: "Selettore data nel formato AAAA-MM-GG" },
  { value: "FILE", label: "File allegato", description: "Uno o più file cifrati e allegati al record" },
];

export function AddColumnDialog({ existingColumns, onCancel, onConfirm }: AddColumnDialogProps) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<NewColumnKind>("TESTO");
  const [error, setError] = useState("");

  function handleConfirm() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Il nome della colonna è obbligatorio");
      return;
    }
    if (existingColumns.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setError("Esiste già una colonna con questo nome");
      return;
    }
    onConfirm(trimmed, kind);
  }

  return (
    <Modal
      title="Aggiungi colonna"
      onClose={onCancel}
      width={420}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onCancel}>
            Annulla
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm}>
            Aggiungi
          </button>
        </>
      }
    >
      <div className="field">
        <label className="field-label" htmlFor="add-col-name">
          Nome colonna
        </label>
        <input
          id="add-col-name"
          type="text"
          autoFocus
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          placeholder="Ad esempio: Data di nascita"
        />
        {error && <p className="field-error">{error}</p>}
      </div>

      <div className="field">
        <span className="field-label">Tipo</span>
        <div className="column-kind-options">
          {COLUMN_KINDS.map((k) => (
            <label key={k.value} className={`column-kind-option ${kind === k.value ? "column-kind-option-active" : ""}`}>
              <input
                type="radio"
                name="column-kind"
                value={k.value}
                checked={kind === k.value}
                onChange={() => setKind(k.value)}
              />
              <div>
                <span className="column-kind-label">{k.label}</span>
                <span className="column-kind-desc">{k.description}</span>
              </div>
            </label>
          ))}
        </div>
      </div>
    </Modal>
  );
}
