import { useState } from "react";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { Modal } from "../components/Modal";
import type { AttachedFile, CellValue, ColumnInfo, Record as DbRecord } from "../lib/types";
import { desanitizeText, sanitizeText, todayIsoDate, validateDate } from "../lib/validators";
import { deleteAttachment, readLocalFile, storeAttachment } from "../lib/api";
import { formatMultiFileValue, parseMultiFileValue } from "../lib/fileHelpers";
import { useToast } from "../lib/ToastContext";

interface RecordFormDialogProps {
  columns: ColumnInfo[];
  existingRecord: DbRecord | null;
  onCancel: () => void;
  onConfirm: (data: globalThis.Record<string, CellValue>) => void;
}

export function RecordFormDialog({ columns, existingRecord, onCancel, onConfirm }: RecordFormDialogProps) {
  const { showToast } = useToast();
  const dataColumns = columns.filter((c) => c.name !== "id");

  const [values, setValues] = useState<globalThis.Record<string, string>>(() => {
    const initial: globalThis.Record<string, string> = {};
    dataColumns.forEach((col) => {
      const columnIndex = columns.findIndex((c) => c.name === col.name);
      const raw = existingRecord ? existingRecord[columnIndex] : null;
      if (col.special_type === "FILE") {
        initial[col.name] = raw !== null && raw !== undefined ? String(raw) : "";
      } else {
        initial[col.name] = raw !== null && raw !== undefined ? desanitizeText(String(raw)) : "";
      }
    });
    return initial;
  });

  const [errors, setErrors] = useState<globalThis.Record<string, string>>({});
  const [uploading, setUploading] = useState<globalThis.Record<string, boolean>>({});

  // File allegati appena creati durante questa sessione del dialogo, non
  // ancora confermati con il salvataggio: se l'utente annulla, vanno
  // cancellati fisicamente per non lasciare allegati orfani su disco.
  const [pendingNewFiles, setPendingNewFiles] = useState<Set<string>>(new Set());
  // File rimossi dall'utente ma non ancora cancellati fisicamente: la
  // cancellazione avviene solo alla conferma, così un annullamento del
  // dialogo lascia intatti i file originali del record.
  const [pendingRemovedFiles, setPendingRemovedFiles] = useState<Set<string>>(new Set());

  function updateValue(colName: string, value: string) {
    setValues((current) => ({ ...current, [colName]: value }));
    setErrors((current) => ({ ...current, [colName]: "" }));
  }

  async function handleAttachFile(colName: string) {
    try {
      const selected = await openFileDialog({ multiple: false });
      if (!selected || Array.isArray(selected)) return;

      setUploading((current) => ({ ...current, [colName]: true }));
      const fileBytes = await readLocalFile(selected);
      const fileName = selected.split(/[\\/]/).pop() ?? "file";
      const stored = await storeAttachment(fileName, fileBytes);

      const currentFiles = parseMultiFileValue(values[colName] ?? null);
      const updated: AttachedFile[] = [...currentFiles, stored];
      updateValue(colName, formatMultiFileValue(updated));
      setPendingNewFiles((current) => new Set(current).add(stored.stored_name));
      showToast("File allegato con successo", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore durante l'allegato del file", "error");
    } finally {
      setUploading((current) => ({ ...current, [colName]: false }));
    }
  }

  function handleRemoveFile(colName: string, storedName: string) {
    const currentFiles = parseMultiFileValue(values[colName] ?? null);
    const updated = currentFiles.filter((f) => f.stored_name !== storedName);
    updateValue(colName, formatMultiFileValue(updated));

    // Se il file era stato appena aggiunto in questa sessione, basta
    // scartarlo dai file da confermare; altrimenti va marcato per la
    // cancellazione fisica differita al salvataggio.
    if (pendingNewFiles.has(storedName)) {
      setPendingNewFiles((current) => {
        const next = new Set(current);
        next.delete(storedName);
        return next;
      });
      void deleteAttachment(storedName).catch(() => {
        // Il file potrebbe essere già stato rimosso; non è bloccante.
      });
    } else {
      setPendingRemovedFiles((current) => new Set(current).add(storedName));
    }
  }

  async function handleCancel() {
    // Annullamento: qualunque file appena caricato in questa sessione va
    // eliminato fisicamente, dato che non verrà mai referenziato da un
    // record salvato. I file originali marcati per la rimozione restano
    // intatti perché la cancellazione era solo differita alla conferma.
    for (const storedName of pendingNewFiles) {
      try {
        await deleteAttachment(storedName);
      } catch {
        // Non bloccante: il file potrebbe essere già stato rimosso.
      }
    }
    onCancel();
  }

  async function handleConfirm() {
    const newErrors: globalThis.Record<string, string> = {};

    for (const col of dataColumns) {
      const raw = values[col.name] ?? "";
      if (col.special_type === "DATE" && raw.trim() !== "") {
        const result = validateDate(raw);
        if (!result.valid) {
          newErrors[col.name] = result.error;
        }
      }
    }

    if (Object.values(newErrors).some((e) => e)) {
      setErrors(newErrors);
      return;
    }

    for (const storedName of pendingRemovedFiles) {
      try {
        await deleteAttachment(storedName);
      } catch {
        // Non bloccante: il file potrebbe essere già stato rimosso.
      }
    }

    const payload: globalThis.Record<string, CellValue> = {};
    for (const col of dataColumns) {
      const raw = values[col.name] ?? "";
      if (col.special_type === "FILE") {
        payload[col.name] = raw;
      } else {
        payload[col.name] = sanitizeText(raw);
      }
    }
    onConfirm(payload);
  }

  return (
    <Modal
      title={existingRecord ? "Modifica record" : "Nuovo record"}
      onClose={handleCancel}
      width={480}
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={handleCancel}>
            Annulla
          </button>
          <button type="button" className="btn-primary" onClick={handleConfirm}>
            {existingRecord ? "Salva modifiche" : "Crea record"}
          </button>
        </>
      }
    >
      {dataColumns.length === 0 ? (
        <p className="field-hint">Questa tabella non ha colonne definite.</p>
      ) : (
        dataColumns.map((col) => (
          <div className="field" key={col.name}>
            <label className="field-label" htmlFor={`field-${col.name}`}>
              {col.name}
            </label>

            {col.special_type === "DATE" ? (
              <div className="date-field-row">
                <input
                  id={`field-${col.name}`}
                  type="date"
                  value={values[col.name] ?? ""}
                  onChange={(e) => updateValue(col.name, e.target.value)}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => updateValue(col.name, todayIsoDate())}
                >
                  Oggi
                </button>
              </div>
            ) : col.special_type === "FILE" ? (
              <div className="file-field">
                <div className="file-field-list">
                  {parseMultiFileValue(values[col.name] ?? null).map((file) => (
                    <div className="file-chip" key={file.stored_name}>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M13 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
                        <path d="M13 2v7h7" />
                      </svg>
                      <span>{file.original_name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(col.name, file.stored_name)}
                        aria-label={`Rimuovi ${file.original_name}`}
                      >
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
                          <path d="M18 6L6 18M6 6l12 12" />
                        </svg>
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn-secondary file-field-add"
                  onClick={() => handleAttachFile(col.name)}
                  disabled={uploading[col.name]}
                >
                  {uploading[col.name] ? "Cifratura in corso..." : "Allega file"}
                </button>
              </div>
            ) : (
              <input
                id={`field-${col.name}`}
                type="text"
                value={values[col.name] ?? ""}
                onChange={(e) => updateValue(col.name, e.target.value)}
              />
            )}

            {errors[col.name] && <p className="field-error">{errors[col.name]}</p>}
          </div>
        ))
      )}
    </Modal>
  );
}
