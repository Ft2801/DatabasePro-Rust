import { useEffect, useState } from "react";

interface TopbarProps {
  currentTable: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onAddColumn: () => void;
  onAddRecord: () => void;
  onImportCsv: () => void;
  onExportCsv: () => void;
  onBackup: () => void;
  onChangePassword: () => void;
  onShowTutorial: () => void;
  syncActive: boolean;
}

export function Topbar({
  currentTable,
  search,
  onSearchChange,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onAddColumn,
  onAddRecord,
  onImportCsv,
  onExportCsv,
  onBackup,
  onChangePassword,
  onShowTutorial,
  syncActive,
}: TopbarProps) {
  const [pulse, setPulse] = useState(false);

  useEffect(() => {
    if (syncActive) {
      setPulse(true);
      const timeout = window.setTimeout(() => setPulse(false), 900);
      return () => window.clearTimeout(timeout);
    }
    return undefined;
  }, [syncActive]);

  return (
    <header className="topbar">
      <div className="topbar-left">
        <h1 className="topbar-title">{currentTable ?? "Seleziona una tabella"}</h1>
        <div className={`sync-indicator ${pulse ? "sync-indicator-active" : ""}`} title="Stato cifratura su disco">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <rect x="5" y="11" width="14" height="9" rx="1.5" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
          <span>Cifrato</span>
        </div>
        {currentTable && (
          <div className="topbar-search">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="7" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              placeholder="Cerca..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
            />
          </div>
        )}
      </div>

      <div className="topbar-actions">
        {currentTable && (
          <>
            <button type="button" className="btn-ghost btn-icon" onClick={onUndo} disabled={!canUndo} title="Annulla">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
            <button type="button" className="btn-ghost btn-icon" onClick={onRedo} disabled={!canRedo} title="Ripristina">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 12a9 9 0 1 1-9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
                <path d="M21 3v5h-5" />
              </svg>
            </button>
            <span className="topbar-divider" />
            <button type="button" className="btn-secondary" onClick={onAddColumn}>
              + Colonna
            </button>
            <button type="button" className="btn-secondary" onClick={onImportCsv}>
              Importa CSV
            </button>
            <button type="button" className="btn-secondary" onClick={onExportCsv}>
              Esporta CSV
            </button>
            <button type="button" className="btn-primary" onClick={onAddRecord}>
              + Record
            </button>
            <span className="topbar-divider" />
          </>
        )}
        <button type="button" className="btn-ghost btn-icon" onClick={onBackup} title="Crea backup">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
            <path d="M7 10l5 5 5-5M12 15V3" />
          </svg>
        </button>
        <button type="button" className="btn-ghost btn-icon" onClick={onChangePassword} title="Cambia password">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
        <button type="button" className="btn-ghost btn-icon" onClick={onShowTutorial} title="Guida">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <path d="M9.5 9a2.5 2.5 0 0 1 5 0c0 1.5-2.5 2-2.5 3.5" />
            <path d="M12 17h.01" />
          </svg>
        </button>
      </div>
    </header>
  );
}
