import { useEffect, useState } from "react";
import { appVersion } from "../lib/api";

interface SidebarProps {
  tables: string[];
  currentTable: string | null;
  onSelectTable: (table: string) => void;
  onNewTable: () => void;
  onDeleteTable: (table: string) => void;
}

export function Sidebar({ tables, currentTable, onSelectTable, onNewTable, onDeleteTable }: SidebarProps) {
  const [version, setVersion] = useState("");

  useEffect(() => {
    let active = true;
    appVersion()
      .then((v) => {
        if (active) setVersion(v);
      })
      .catch(() => {
        if (active) setVersion("1.0.0");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <aside className="sidebar">
      <div className="sidebar-header">
        <span className="sidebar-title">Tabelle</span>
        <button type="button" className="btn-ghost btn-icon" onClick={onNewTable} aria-label="Nuova tabella" title="Nuova tabella">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
      </div>

      <div className="sidebar-list">
        {tables.length === 0 ? (
          <p className="sidebar-empty">Nessuna tabella. Creane una per iniziare.</p>
        ) : (
          tables.map((table) => (
            <div
              key={table}
              className={`sidebar-item ${currentTable === table ? "sidebar-item-active" : ""}`}
              onClick={() => onSelectTable(table)}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                <rect x="3" y="4" width="18" height="16" rx="2" />
                <path d="M3 9h18M9 9v11" />
              </svg>
              <span className="sidebar-item-name">{table}</span>
              <button
                type="button"
                className="sidebar-item-delete"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteTable(table);
                }}
                aria-label={`Elimina tabella ${table}`}
                title="Elimina tabella"
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0-1 14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2L4 6h16z" />
                </svg>
              </button>
            </div>
          ))
        )}
      </div>

      <div className="sidebar-footer">
        <span className="sidebar-brand">DatabasePro</span>
        {version && <span className="sidebar-version">v{version}</span>}
      </div>
    </aside>
  );
}
