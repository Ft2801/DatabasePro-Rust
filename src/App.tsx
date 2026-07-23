import { useCallback, useEffect, useState } from "react";
import { save as saveFileDialog, open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { LoginScreen } from "./components/LoginScreen";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { DataGrid } from "./components/DataGrid";
import { ToastStack } from "./components/ToastStack";
import { ToastProvider, useToast } from "./lib/ToastContext";
import { NewTableDialog } from "./dialogs/NewTableDialog";
import { AddColumnDialog } from "./dialogs/AddColumnDialog";
import { RecordFormDialog } from "./dialogs/RecordFormDialog";
import { ChangePasswordDialog } from "./dialogs/ChangePasswordDialog";
import { ConfirmDialog } from "./dialogs/ConfirmDialog";
import { TutorialDialog } from "./dialogs/TutorialDialog";
import type { CellValue, ColumnInfo, NewColumnKind, Record as DbRecord } from "./lib/types";
import {
  addColumn,
  canRedo,
  canUndo,
  createTable,
  dbBackup,
  dbOpen,
  deleteRecord,
  dropTable,
  exportCsv,
  getColumns,
  getRecords,
  getTables,
  importCsv,
  insertRecord,
  openAttachment,
  performRedo,
  performUndo,
  renameColumn,
  updateRecord,
} from "./lib/api";
import { parseMultiFileValue } from "./lib/fileHelpers";

import "./components/ToastStack.css";
import "./components/LoginScreen.css";
import "./components/Sidebar.css";
import "./components/Topbar.css";
import "./components/DataGrid.css";
import "./styles/components.css";
import "./dialogs/NewTableDialog.css";
import "./dialogs/AddColumnDialog.css";
import "./dialogs/RecordFormDialog.css";
import "./dialogs/TutorialDialog.css";
import "./App.css";

type ActiveDialog =
  | { kind: "none" }
  | { kind: "new-table" }
  | { kind: "add-column" }
  | { kind: "record-form"; record: DbRecord | null }
  | { kind: "change-password" }
  | { kind: "tutorial" }
  | { kind: "confirm-delete-table"; table: string }
  | { kind: "confirm-delete-record"; recordId: number };

function AppShell() {
  const { showToast } = useToast();

  const [authenticated, setAuthenticated] = useState(false);
  const [tables, setTables] = useState<string[]>([]);
  const [currentTable, setCurrentTable] = useState<string | null>(null);
  const [columns, setColumns] = useState<ColumnInfo[]>([]);
  const [records, setRecords] = useState<DbRecord[]>([]);
  const [search, setSearch] = useState("");
  const [undoAvailable, setUndoAvailable] = useState(false);
  const [redoAvailable, setRedoAvailable] = useState(false);
  const [syncTick, setSyncTick] = useState(0);
  const [dialog, setDialog] = useState<ActiveDialog>({ kind: "none" });
  const [loadingTable, setLoadingTable] = useState(false);

  const refreshUndoState = useCallback(async () => {
    const [u, r] = await Promise.all([canUndo(), canRedo()]);
    setUndoAvailable(u);
    setRedoAvailable(r);
  }, []);

  const loadTables = useCallback(async () => {
    try {
      const list = await getTables();
      setTables(list);
      return list;
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nel caricamento delle tabelle", "error");
      return [];
    }
  }, [showToast]);

  const loadTableData = useCallback(
    async (tableName: string, searchTerm?: string) => {
      setLoadingTable(true);
      try {
        const [cols, data] = await Promise.all([getColumns(tableName), getRecords(tableName, searchTerm)]);
        setColumns(cols);
        setRecords(data.records);
        await refreshUndoState();
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Errore nel caricamento della tabella", "error");
      } finally {
        setLoadingTable(false);
      }
    },
    [refreshUndoState, showToast],
  );

  useEffect(() => {
    if (!authenticated) return;
    (async () => {
      try {
        await dbOpen();
        const list = await loadTables();
        const firstTable = list[0];
        if (firstTable !== undefined) {
          setCurrentTable(firstTable);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : "Errore nell'apertura del database", "error");
      }
    })();
  }, [authenticated, loadTables, showToast]);

  useEffect(() => {
    if (currentTable) {
      loadTableData(currentTable, search || undefined);
    } else {
      setColumns([]);
      setRecords([]);
    }
    // La ricerca è intenzionalmente esclusa dalle dipendenze dirette qui:
    // viene gestita dal debounce dedicato più sotto per evitare richieste
    // eccessive ad ogni singolo carattere digitato.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTable]);

  useEffect(() => {
    if (!currentTable) return;
    const timeout = window.setTimeout(() => {
      loadTableData(currentTable, search || undefined);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [search, currentTable, loadTableData]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const isModifierPressed = event.ctrlKey || event.metaKey;
      if (!isModifierPressed || event.key.toLowerCase() !== "z") return;
      if (dialog.kind !== "none") return;

      const target = event.target as HTMLElement | null;
      const isEditingField =
        target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (isEditingField) return;

      event.preventDefault();
      if (event.shiftKey) {
        handleRedo();
      } else {
        handleUndo();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialog.kind, currentTable, search]);

  function markSynced() {
    setSyncTick((t) => t + 1);
  }

  async function handleSelectTable(table: string) {
    setSearch("");
    setCurrentTable(table);
  }

  async function handleCreateTable(tableName: string, cols: { name: string; kind: NewColumnKind }[]) {
    try {
      await createTable(
        tableName,
        cols.map((c) => ({ name: c.name, col_type: c.kind })),
      );
      setDialog({ kind: "none" });
      await loadTables();
      setCurrentTable(tableName);
      markSynced();
      showToast(`Tabella "${tableName}" creata`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nella creazione della tabella", "error");
    }
  }

  function requestDeleteTable(table: string) {
    setDialog({ kind: "confirm-delete-table", table });
  }

  async function confirmDeleteTable(table: string) {
    try {
      await dropTable(table);
      setDialog({ kind: "none" });
      const list = await loadTables();
      if (currentTable === table) {
        setCurrentTable(list[0] ?? null);
      }
      markSynced();
      showToast(`Tabella "${table}" eliminata`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nell'eliminazione della tabella", "error");
    }
  }

  async function handleAddColumn(name: string, kind: NewColumnKind) {
    if (!currentTable) return;
    try {
      await addColumn(currentTable, name, kind);
      setDialog({ kind: "none" });
      await loadTableData(currentTable, search || undefined);
      markSynced();
      showToast(`Colonna "${name}" aggiunta`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nell'aggiunta della colonna", "error");
    }
  }

  async function handleRenameColumn(oldName: string, newName: string) {
    if (!currentTable) return;
    try {
      await renameColumn(currentTable, oldName, newName);
      await loadTableData(currentTable, search || undefined);
      markSynced();
      showToast(`Colonna rinominata in "${newName}"`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nella rinomina della colonna", "error");
    }
  }

  async function handleSubmitRecord(data: globalThis.Record<string, CellValue>) {
    if (!currentTable) return;
    const isEdit = dialog.kind === "record-form" && dialog.record !== null;
    try {
      if (isEdit && dialog.kind === "record-form" && dialog.record) {
        const idIndex = columns.findIndex((c) => c.name === "id");
        if (idIndex === -1) {
          showToast("Colonna ID non trovata nella tabella", "error");
          return;
        }
        const recordId = Number(dialog.record[idIndex]);
        await updateRecord(currentTable, recordId, data);
        showToast("Record aggiornato", "success");
      } else {
        await insertRecord(currentTable, data);
        showToast("Record creato", "success");
      }
      setDialog({ kind: "none" });
      await loadTableData(currentTable, search || undefined);
      markSynced();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nel salvataggio del record", "error");
    }
  }

  function requestDeleteRecord(recordId: number) {
    setDialog({ kind: "confirm-delete-record", recordId });
  }

  async function confirmDeleteRecord(recordId: number) {
    if (!currentTable) return;
    try {
      await deleteRecord(currentTable, recordId);
      setDialog({ kind: "none" });
      await loadTableData(currentTable, search || undefined);
      markSynced();
      showToast("Record eliminato", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nell'eliminazione del record", "error");
    }
  }

  async function handleUndo() {
    try {
      const message = await performUndo();
      if (currentTable) {
        await loadTableData(currentTable, search || undefined);
      }
      markSynced();
      showToast(message, "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Nessuna operazione da annullare", "error");
    }
  }

  async function handleRedo() {
    try {
      const message = await performRedo();
      if (currentTable) {
        await loadTableData(currentTable, search || undefined);
      }
      markSynced();
      showToast(message, "info");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Nessuna operazione da ripristinare", "error");
    }
  }

  async function handleExportCsv() {
    if (!currentTable) return;
    try {
      const path = await saveFileDialog({
        defaultPath: `${currentTable}.csv`,
        filters: [{ name: "CSV", extensions: ["csv"] }],
      });
      if (!path) return;
      await exportCsv(currentTable, path);
      showToast("Esportazione CSV completata", "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nell'esportazione CSV", "error");
    }
  }

  async function handleImportCsv() {
    if (!currentTable) return;
    try {
      const path = await openFileDialog({
        multiple: false,
        filters: [{ name: "CSV", extensions: ["csv"] }],
      });
      if (!path || Array.isArray(path)) return;
      const count = await importCsv(currentTable, path);
      await loadTableData(currentTable, search || undefined);
      markSynced();
      showToast(`Importati ${count} record`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nell'importazione CSV", "error");
    }
  }

  async function handleBackup() {
    try {
      const fileName = await dbBackup();
      showToast(`Backup creato: ${fileName}`, "success");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nella creazione del backup", "error");
    }
  }

  async function handleOpenFileColumn(record: DbRecord, columnIndex: number) {
    const raw = record[columnIndex];
    if (raw === null || raw === undefined) return;
    const files = parseMultiFileValue(String(raw));
    if (files.length === 0) return;
    try {
      for (const file of files) {
        await openAttachment(file.stored_name, file.original_name);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Errore nell'apertura del file", "error");
    }
  }

  if (!authenticated) {
    return <LoginScreen onAuthenticated={() => setAuthenticated(true)} />;
  }

  return (
    <div className="app-shell">
      <Sidebar
        tables={tables}
        currentTable={currentTable}
        onSelectTable={handleSelectTable}
        onNewTable={() => setDialog({ kind: "new-table" })}
        onDeleteTable={requestDeleteTable}
      />

      <div className="app-main">
        <Topbar
          currentTable={currentTable}
          search={search}
          onSearchChange={setSearch}
          canUndo={undoAvailable}
          canRedo={redoAvailable}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onAddColumn={() => setDialog({ kind: "add-column" })}
          onAddRecord={() => setDialog({ kind: "record-form", record: null })}
          onImportCsv={handleImportCsv}
          onExportCsv={handleExportCsv}
          onBackup={handleBackup}
          onChangePassword={() => setDialog({ kind: "change-password" })}
          onShowTutorial={() => setDialog({ kind: "tutorial" })}
          syncActive={syncTick > 0}
        />

        {!currentTable ? (
          <div className="empty-state">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M3 9h18M9 9v11" />
            </svg>
            <h3>Nessuna tabella selezionata</h3>
            <p>Crea una nuova tabella dalla barra laterale per iniziare a inserire dati.</p>
          </div>
        ) : loadingTable ? (
          <div className="empty-state">
            <p>Caricamento in corso...</p>
          </div>
        ) : (
          <DataGrid
            columns={columns}
            records={records}
            onEditRecord={(record) => setDialog({ kind: "record-form", record })}
            onDeleteRecord={requestDeleteRecord}
            onOpenFileColumn={handleOpenFileColumn}
            onRenameColumn={handleRenameColumn}
          />
        )}
      </div>

      {dialog.kind === "new-table" && (
        <NewTableDialog
          existingTables={tables}
          onCancel={() => setDialog({ kind: "none" })}
          onConfirm={handleCreateTable}
        />
      )}

      {dialog.kind === "add-column" && (
        <AddColumnDialog
          existingColumns={columns}
          onCancel={() => setDialog({ kind: "none" })}
          onConfirm={handleAddColumn}
        />
      )}

      {dialog.kind === "record-form" && (
        <RecordFormDialog
          columns={columns}
          existingRecord={dialog.record}
          onCancel={() => setDialog({ kind: "none" })}
          onConfirm={handleSubmitRecord}
        />
      )}

      {dialog.kind === "change-password" && (
        <ChangePasswordDialog
          onCancel={() => setDialog({ kind: "none" })}
          onSuccess={() => setDialog({ kind: "none" })}
        />
      )}

      {dialog.kind === "tutorial" && <TutorialDialog onClose={() => setDialog({ kind: "none" })} />}

      {dialog.kind === "confirm-delete-table" && (
        <ConfirmDialog
          title="Elimina tabella"
          message={`Sei sicuro di voler eliminare la tabella "${dialog.table}"? Questa azione non può essere annullata e tutti i dati, compresi gli allegati, verranno rimossi definitivamente.`}
          confirmLabel="Elimina tabella"
          danger
          onCancel={() => setDialog({ kind: "none" })}
          onConfirm={() => confirmDeleteTable(dialog.table)}
        />
      )}

      {dialog.kind === "confirm-delete-record" && (
        <ConfirmDialog
          title="Elimina record"
          message="Sei sicuro di voler eliminare questo record? Puoi annullare l'operazione subito dopo con il pulsante Annulla nella barra superiore."
          confirmLabel="Elimina record"
          danger
          onCancel={() => setDialog({ kind: "none" })}
          onConfirm={() => confirmDeleteRecord(dialog.recordId)}
        />
      )}

      <ToastStack />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
