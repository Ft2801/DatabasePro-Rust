/**
 * Utilità lato client per la gestione degli allegati: parsing del formato
 * multi-file salvato nelle colonne FILE, e helper per il download tramite
 * l'API del browser (usato per l'anteprima rapida in griglia).
 */
import type { AttachedFile } from "./types";

const SEPARATOR = ";;";

export function parseMultiFileValue(raw: string | null): AttachedFile[] {
  if (!raw || raw.trim() === "") return [];
  return raw
    .split(SEPARATOR)
    .filter((part) => part.trim() !== "")
    .map((part) => {
      const idx = part.indexOf("|");
      if (idx === -1) {
        return { original_name: part, stored_name: part };
      }
      return {
        original_name: part.slice(0, idx),
        stored_name: part.slice(idx + 1),
      };
    });
}

export function formatMultiFileValue(files: AttachedFile[]): string {
  return files.map((f) => `${f.original_name}|${f.stored_name}`).join(SEPARATOR);
}

export function displayFileNames(raw: string | null): string {
  const files = parseMultiFileValue(raw);
  if (files.length === 0) return "";
  return files.map((f) => f.original_name).join(", ");
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Avvia il download di un file decodificato nel browser dell'utente. */
export function triggerBrowserDownload(data: Uint8Array, fileName: string): void {
  const blob = new Blob([new Uint8Array(data)]);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
