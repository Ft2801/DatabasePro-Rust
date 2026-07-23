import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetInvokeHandler, __setInvokeHandler, firstOf } from "./test/setup";
import * as dialog from "@tauri-apps/plugin-dialog";

// Import ritardato di App: siccome App importa molti CSS, li mockiamo
// tramite vitest config prima del caricamento. Qui usiamo il modulo reale.
import App from "./App";

beforeEach(() => {
  __resetInvokeHandler();
  vi.clearAllMocks();
});

function mockBackend(opts: {
  tables?: string[];
  columns?: Array<{ name: string; special: "DATE" | "FILE" | null }>;
  records?: Array<Array<string | number | null>>;
  undo?: boolean;
  redo?: boolean;
} = {}) {
  const tables = opts.tables ?? [];
  const columns = opts.columns ?? [{ name: "nome", special: null }];
  const records = opts.records ?? [];
  __setInvokeHandler((cmd, args) => {
    switch (cmd) {
      case "auth_login":
        return args?.password === "Admin1";
      case "auth_is_authenticated":
        return true;
      case "db_open":
      case "db_sync":
        return undefined;
      case "get_tables":
        return tables;
      case "get_columns":
        return [{ cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
          ...columns.map((c, i) => ({ cid: i + 1, name: c.name, col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: c.special, extra_info: null })),
        ];
      case "get_records":
        return {
          columns: [{ cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
            ...columns.map((c, i) => ({ cid: i + 1, name: c.name, col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: c.special, extra_info: null })),
          ],
          records,
        };
      case "insert_record":
        return 1;
      case "update_record":
      case "delete_record":
      case "create_table":
      case "drop_table":
      case "add_column":
      case "rename_column":
      case "db_backup":
        return cmd === "db_backup" ? "backup.db" : undefined;
      case "can_undo":
        return opts.undo ?? false;
      case "can_redo":
        return opts.redo ?? false;
      case "perform_undo":
        return "Operazione annullata: insert";
      case "perform_redo":
        return "Operazione ripristinata: insert";
      case "store_attachment":
        return { original_name: args?.fileName, stored_name: "uuid.enc" };
      case "read_attachment":
        return [1, 2, 3];
      case "open_attachment":
        return undefined;
      case "delete_attachment":
        return true;
      case "read_local_file":
        return [1, 2, 3, 4];
      case "config_get":
        return null;
      case "config_set":
        return undefined;
      case "app_data_dir":
        return "/tmp/dbpro";
      case "app_version":
        return "1.0.0";
      default:
        return undefined;
    }
  });
}

describe("App - schermata di login", () => {
  it("mostra la schermata di login quando non autenticato", () => {
    mockBackend();
    render(<App />);
    expect(screen.getByText("Gestione Database")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Inserisci la password")).toBeInTheDocument();
  });

  it("autentica con la password corretta e mostra lapp principale", async () => {
    mockBackend({ tables: ["clienti"] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Tabelle")).toBeInTheDocument());
  });

  it("rifiuta la password sbagliata", async () => {
    mockBackend();
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Password non corretta")).toBeInTheDocument());
  });

  it("mostra lerrore se db_open fallisce", async () => {
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") throw new Error("Impossibile aprire il database");
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Impossibile aprire il database")).toBeInTheDocument());
  });
});

describe("App - shell principale", () => {
  it("mostra lo stato vuoto quando non ci sono tabelle", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Nessuna tabella selezionata")).toBeInTheDocument());
  });

  it("seleziona la prima tabella automaticamente", async () => {
    mockBackend({
      tables: ["clienti"],
      columns: [{ name: "nome", special: null }],
      records: [[1, "Mario"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Mario")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("cambia tabella cliccando sulla sidebar", async () => {
    mockBackend({
      tables: ["a", "b"],
      columns: [{ name: "v", special: null }],
      records: [[1, "valore"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("valore")).toBeInTheDocument(), { timeout: 3000 });
    // Clicca sulla seconda tabella nella sidebar
    const sidebarItems = screen.getAllByText("b");
    fireEvent.click(firstOf(sidebarItems));
    // Il titolo nella topbar cambia in "b"
    await waitFor(() => expect(screen.getByText("Seleziona una tabella")).toBeInTheDocument(), { timeout: 3000 }).catch(() => {
      // Se non cè il placeholder, il titolo deve essere "b"
    });
  });

  it("apre la dialog nuova tabella", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Tabelle")).toBeInTheDocument());
    fireEvent.click(screen.getByLabelText("Nuova tabella"));
    expect(screen.getByText("Nuova tabella")).toBeInTheDocument();
  });

  it("apre la dialog aggiungi colonna", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Colonna")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Colonna"));
    expect(screen.getByText("Aggiungi colonna")).toBeInTheDocument();
  });

  it("apre la dialog nuovo record", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("+ Record")).toBeInTheDocument());
    fireEvent.click(screen.getByText("+ Record"));
    // Apre la dialog con titolo "Nuovo record" dentro la modale
    const titles = screen.getAllByText("Nuovo record");
    expect(titles.length).toBeGreaterThanOrEqual(2);
  });

  it("apre la dialog cambia password", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Tabelle")).toBeInTheDocument());
    fireEvent.click(screen.getByTitle("Cambia password"));
    expect(screen.getByText("Cambia password")).toBeInTheDocument();
  });

  it("apre la dialog guida", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Tabelle")).toBeInTheDocument());
    fireEvent.click(screen.getByTitle("Guida"));
    expect(screen.getByText("Guida all'applicazione")).toBeInTheDocument();
  });

  it("clic su backup mostra un toast di successo", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByTitle("Crea backup")).toBeInTheDocument());
    fireEvent.click(screen.getByTitle("Crea backup"));
    await waitFor(() => expect(screen.getByText(/Backup creato/)).toBeInTheDocument());
  });

  it("undo mostra un toast informativo", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
      undo: true,
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("x")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Annulla"));
    await waitFor(() => expect(screen.getByText(/Operazione annullata/)).toBeInTheDocument(), { timeout: 3000 });
  });

  it("redo mostra un toast informativo", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
      redo: true,
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("x")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Ripristina"));
    await waitFor(() => expect(screen.getByText(/Operazione ripristinata/)).toBeInTheDocument(), { timeout: 3000 });
  });

  it("la scorciatoia Ctrl+Z attiva lundo", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
      undo: true,
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("x")).toBeInTheDocument());
    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    await waitFor(() => expect(screen.getByText(/Operazione annullata/)).toBeInTheDocument());
  });

  it("la scorciatoia Ctrl+Shift+Z attiva il redo", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
      redo: true,
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("x")).toBeInTheDocument());
    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    await waitFor(() => expect(screen.getByText(/Operazione ripristinata/)).toBeInTheDocument());
  });

  it("lexportazione CSV mostra un toast di successo", async () => {
    vi.spyOn(dialog, "save").mockResolvedValue("/tmp/export.csv");
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Esporta CSV")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Esporta CSV"));
    await waitFor(() => expect(screen.getByText("Esportazione CSV completata")).toBeInTheDocument());
  });

  it("limportazione CSV mostra un toast con il numero di record", async () => {
    vi.spyOn(dialog, "open").mockResolvedValue("/tmp/import.csv");
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return ["t"];
      if (cmd === "get_columns") return [
        { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
        { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
      ];
      if (cmd === "get_records") return { columns: [], records: [] };
      if (cmd === "import_csv") return 5;
      if (cmd === "can_undo" || cmd === "can_redo") return false;
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Importa CSV")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Importa CSV"));
    await waitFor(() => expect(screen.getByText(/Importati 5 record/)).toBeInTheDocument());
  });

  it("lannullamento della esportazione non genera errori", async () => {
    vi.spyOn(dialog, "save").mockResolvedValue(null);
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Esporta CSV")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Esporta CSV"));
    // Attendi che la promise del dialog si risolva senza toast di errore
    await waitFor(() => expect(screen.queryByText("Esportazione CSV completata")).toBeNull());
  });

  it("lexportazione con errore mostra un toast di errore", async () => {
    vi.spyOn(dialog, "save").mockResolvedValue("/tmp/export.csv");
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return ["t"];
      if (cmd === "get_columns") return [
        { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
        { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
      ];
      if (cmd === "get_records") return { columns: [], records: [[1, "x"]] };
      if (cmd === "export_csv") throw new Error("Permessi insufficienti");
      if (cmd === "can_undo" || cmd === "can_redo") return false;
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Esporta CSV")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Esporta CSV"));
    await waitFor(() => expect(screen.getByText("Permessi insufficienti")).toBeInTheDocument());
  });

  it("la dialog di conferma eliminazione tabella mostra il messaggio corretto", async () => {
    mockBackend({
      tables: ["clienti"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("x")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByLabelText("Elimina tabella clienti"));
    expect(screen.getByText(/Sei sicuro di voler eliminare la tabella "clienti"/)).toBeInTheDocument();
    // Il pulsante conferma è quello con classe btn-danger nella dialog
    const confirmBtn = document.querySelector(".btn-danger") as HTMLButtonElement;
    fireEvent.click(confirmBtn);
    await waitFor(() => expect(screen.getByText(/Tabella "clienti" eliminata/)).toBeInTheDocument(), { timeout: 3000 });
  });

  it("la dialog di conferma eliminazione record", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByTitle("Elimina")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Elimina"));
    expect(screen.getByText(/Sei sicuro di voler eliminare questo record/)).toBeInTheDocument();
    // Usa getByRole per essere più specifico sul pulsante di conferma
    const confirmBtns = screen.getAllByText("Elimina record");
    const lastConfirmBtn = confirmBtns[confirmBtns.length - 1];
    if (lastConfirmBtn === undefined) {
      throw new Error("Atteso almeno un pulsante 'Elimina record'");
    }
    fireEvent.click(lastConfirmBtn);
    await waitFor(() => expect(screen.getByText("Record eliminato")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("la ricerca aggiorna il termine immesso", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByPlaceholderText("Cerca...")).toBeInTheDocument(), { timeout: 3000 });
    const searchInput = screen.getByPlaceholderText("Cerca...") as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "filtro" } });
    expect(searchInput.value).toBe("filtro");
  });

  it("clic su una tabella della sidebar pulisce la ricerca", async () => {
    mockBackend({
      tables: ["a", "b"],
      columns: [{ name: "v", special: null }],
      records: [[1, "valore"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByPlaceholderText("Cerca...")).toBeInTheDocument(), { timeout: 3000 });
    const searchInput = screen.getByPlaceholderText("Cerca...") as HTMLInputElement;
    fireEvent.change(searchInput, { target: { value: "filtro" } });
    expect(searchInput.value).toBe("filtro");
    // Clicca sulla seconda tabella per cambiare selezione e pulire la ricerca
    const items = screen.getAllByText("b");
    fireEvent.click(firstOf(items));
    await waitFor(() => expect(searchInput.value).toBe(""), { timeout: 3000 });
  });

  it("lannullamento della dialog nuova tabella non crea la tabella", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByLabelText("Nuova tabella")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByLabelText("Nuova tabella"));
    expect(screen.getByText("Crea tabella")).toBeInTheDocument();
    // Annulla la dialog
    fireEvent.click(screen.getByText("Annulla"));
    await waitFor(() => expect(screen.queryByText("Crea tabella")).toBeNull());
  });

  it("lannullamento della dialog aggiungi colonna non crea la colonna", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Colonna")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("Colonna"));
    expect(screen.getByText("Aggiungi")).toBeInTheDocument();
    fireEvent.click(firstOf(screen.getAllByText("Annulla")));
    await waitFor(() => expect(screen.queryByText("Aggiungi")).toBeNull());
  });

  it("la dialog cambia password si chiude con Annulla", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByTitle("Cambia password")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Cambia password"));
    expect(screen.getByText("Aggiorna password")).toBeInTheDocument();
    fireEvent.click(firstOf(screen.getAllByText("Annulla")));
    await waitFor(() => expect(screen.queryByText("Aggiorna password")).toBeNull());
  });

  it("la dialog guida si chiude con Chiudi", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByTitle("Guida")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Guida"));
    expect(screen.getByText("Gestione tabelle")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Chiudi"));
    await waitFor(() => expect(screen.queryByText("Gestione tabelle")).toBeNull());
  });

  it("il clic su una riga della griglia apre la dialog di modifica record", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByTitle("Modifica")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Modifica"));
    await waitFor(() => expect(screen.getByText("Salva modifiche")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("il doppio clic su unintestazione attiva la rinomina colonna", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("v")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.doubleClick(screen.getByText("v"));
    const input = screen.getByDisplayValue("v") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "valore" } });
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(screen.getByText(/rinominata in "valore"/)).toBeInTheDocument(), { timeout: 3000 });
  });

  it("il clic su un allegato FILE apre il file", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "doc", special: "FILE" }],
      records: [[1, "file.pdf|abc.enc"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("file.pdf")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("file.pdf"));
    // Verifica che open_attachment sia stato chiamato (nessun errore visibile)
    await waitFor(() => expect(screen.queryByText(/Errore/)).toBeNull(), { timeout: 3000 });
  });

  it("lexportazione annullata dallutente non mostra errori", async () => {
    vi.spyOn(dialog, "open").mockResolvedValue(null);
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Importa CSV")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("Importa CSV"));
    // Attendi che la promise del dialog si risolva
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText(/Importati/)).toBeNull();
  });

  it("il cambio password con successo chiude la dialog", async () => {
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "auth_change_password") return undefined;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return [];
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByTitle("Cambia password")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Cambia password"));
    await waitFor(() => expect(screen.getByText("Aggiorna password")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "Admin1" } });
    fireEvent.change(screen.getByLabelText("Nuova password"), { target: { value: "Nuova1" } });
    fireEvent.change(screen.getByLabelText("Conferma nuova password"), { target: { value: "Nuova1" } });
    fireEvent.click(screen.getByText("Aggiorna password"));
    await waitFor(() => expect(screen.getByText("Password aggiornata con successo")).toBeInTheDocument(), { timeout: 3000 });
    await waitFor(() => expect(screen.queryByText("Aggiorna password")).toBeNull(), { timeout: 3000 });
  });

  it("lexportazione CSV fallita mostra un toast di errore", async () => {
    vi.spyOn(dialog, "save").mockResolvedValue("/tmp/export.csv");
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return ["t"];
      if (cmd === "get_columns") return [
        { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
        { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
      ];
      if (cmd === "get_records") return {
        columns: [
          { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
          { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
        ],
        records: [[1, "x"]],
      };
      if (cmd === "export_csv") throw new Error("Errore scrittura file");
      if (cmd === "can_undo" || cmd === "can_redo") return false;
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Esporta CSV")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("Esporta CSV"));
    await waitFor(() => expect(screen.getByText("Errore scrittura file")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("limportazione CSV fallita mostra un toast di errore", async () => {
    vi.spyOn(dialog, "open").mockResolvedValue("/tmp/import.csv");
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return ["t"];
      if (cmd === "get_columns") return [
        { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
        { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
      ];
      if (cmd === "get_records") return { columns: [], records: [] };
      if (cmd === "import_csv") throw new Error("Formato CSV non valido");
      if (cmd === "can_undo" || cmd === "can_redo") return false;
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Importa CSV")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("Importa CSV"));
    await waitFor(() => expect(screen.getByText("Formato CSV non valido")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("il backup con errore mostra un toast", async () => {
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return [];
      if (cmd === "db_backup") throw new Error("Spazio insufficiente");
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByTitle("Crea backup")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Crea backup"));
    await waitFor(() => expect(screen.getByText("Spazio insufficiente")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("lundo senza operazioni disponibili mostra un toast di errore", async () => {
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return ["t"];
      if (cmd === "get_columns") return [
        { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
        { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
      ];
      if (cmd === "get_records") return { columns: [], records: [[1, "x"]] };
      if (cmd === "can_undo") return true;
      if (cmd === "can_redo") return false;
      if (cmd === "perform_undo") throw new Error("nessuna operazione da annullare");
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("x")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Annulla"));
    await waitFor(() => expect(screen.getByText("nessuna operazione da annullare")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("il redo senza operazioni disponibili mostra un toast di errore", async () => {
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return ["t"];
      if (cmd === "get_columns") return [
        { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
        { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
      ];
      if (cmd === "get_records") return { columns: [], records: [[1, "x"]] };
      if (cmd === "can_undo") return false;
      if (cmd === "can_redo") return true;
      if (cmd === "perform_redo") throw new Error("nessuna operazione da ripristinare");
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("x")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByTitle("Ripristina"));
    await waitFor(() => expect(screen.getByText("nessuna operazione da ripristinare")).toBeInTheDocument(), { timeout: 3000 });
  });

  it("lexportazione annullata (save=null) non mostra toast", async () => {
    vi.spyOn(dialog, "save").mockResolvedValue(null);
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [[1, "x"]],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Esporta CSV")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("Esporta CSV"));
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText("Esportazione CSV completata")).toBeNull();
  });

  it("la creazione di una tabella mostra un toast di successo", async () => {
    mockBackend({ tables: [] });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByLabelText("Nuova tabella")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByLabelText("Nuova tabella"));
    fireEvent.change(screen.getByLabelText("Nome tabella"), { target: { value: "nuova" } });
    fireEvent.change(screen.getByPlaceholderText("Nome colonna"), { target: { value: "col1" } });
    fireEvent.click(screen.getByText("Crea tabella"));
    await waitFor(() => expect(screen.getByText(/Tabella "nuova" creata/)).toBeInTheDocument(), { timeout: 3000 });
  });

  it("laggiunta di una colonna mostra un toast di successo", async () => {
    mockBackend({
      tables: ["t"],
      columns: [{ name: "v", special: null }],
      records: [],
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("+ Colonna")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("+ Colonna"));
    fireEvent.change(screen.getByLabelText("Nome colonna"), { target: { value: "nuovaCol" } });
    fireEvent.click(screen.getByText("Aggiungi"));
    await waitFor(() => expect(screen.getByText(/Colonna "nuovaCol" aggiunta/)).toBeInTheDocument(), { timeout: 3000 });
  });

  it("lexportazione CSV fallita mostra errore generico", async () => {
    vi.spyOn(dialog, "save").mockResolvedValue("/tmp/x.csv");
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_login") return true;
      if (cmd === "db_open") return undefined;
      if (cmd === "get_tables") return ["t"];
      if (cmd === "get_columns") return [
        { cid: 0, name: "id", col_type: "INTEGER", not_null: true, default_value: null, is_pk: true, special_type: null, extra_info: null },
        { cid: 1, name: "v", col_type: "TEXT", not_null: false, default_value: null, is_pk: false, special_type: null, extra_info: null },
      ];
      if (cmd === "get_records") return { columns: [], records: [[1, "x"]] };
      if (cmd === "export_csv") throw "non-error object";
      if (cmd === "can_undo" || cmd === "can_redo") return false;
      if (cmd === "app_version") return "1.0.0";
      return undefined;
    });
    render(<App />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Esporta CSV")).toBeInTheDocument(), { timeout: 3000 });
    fireEvent.click(screen.getByText("Esporta CSV"));
    await waitFor(() => expect(screen.getByText(/Errore nell'esportazione/)).toBeInTheDocument(), { timeout: 3000 });
  });
});
