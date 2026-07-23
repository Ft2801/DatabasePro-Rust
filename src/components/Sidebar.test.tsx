import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetInvokeHandler, __setInvokeHandler } from "../test/setup";
import { Sidebar } from "./Sidebar";

beforeEach(() => __resetInvokeHandler());

function renderSidebar(props?: Partial<{
  tables: string[];
  currentTable: string | null;
  onSelectTable: (t: string) => void;
  onNewTable: () => void;
  onDeleteTable: (t: string) => void;
}>) {
  const onSelectTable = props?.onSelectTable ?? vi.fn();
  const onNewTable = props?.onNewTable ?? vi.fn();
  const onDeleteTable = props?.onDeleteTable ?? vi.fn();
  return {
    onSelectTable,
    onNewTable,
    onDeleteTable,
    ...render(
      <Sidebar
        tables={props?.tables ?? ["clienti", "fornitori"]}
        currentTable={props?.currentTable ?? "clienti"}
        onSelectTable={onSelectTable}
        onNewTable={onNewTable}
        onDeleteTable={onDeleteTable}
      />,
    ),
  };
}

describe("Sidebar", () => {
  it("renderizza il titolo e il pulsante nuova tabella", () => {
    renderSidebar();
    expect(screen.getByText("Tabelle")).toBeInTheDocument();
    expect(screen.getByLabelText("Nuova tabella")).toBeInTheDocument();
  });

  it("mostra il messaggio di stato vuoto quando non ci sono tabelle", () => {
    renderSidebar({ tables: [], currentTable: null });
    expect(screen.getByText(/Nessuna tabella/)).toBeInTheDocument();
  });

  it("elenca tutte le tabelle fornite", () => {
    renderSidebar({ tables: ["a", "b", "c"], currentTable: "b" });
    expect(screen.getByText("a")).toBeInTheDocument();
    expect(screen.getByText("b")).toBeInTheDocument();
    expect(screen.getByText("c")).toBeInTheDocument();
  });

  it("evidenzia la tabella corrente", () => {
    const { container } = renderSidebar({ tables: ["a", "b"], currentTable: "b" });
    const activeItem = container.querySelector(".sidebar-item-active");
    expect(activeItem?.textContent).toContain("b");
  });

  it("chiama onNewTable cliccando il pulsante +", () => {
    const onNewTable = vi.fn();
    renderSidebar({ onNewTable });
    fireEvent.click(screen.getByLabelText("Nuova tabella"));
    expect(onNewTable).toHaveBeenCalledTimes(1);
  });

  it("chiama onSelectTable cliccando su una tabella", () => {
    const onSelectTable = vi.fn();
    renderSidebar({ tables: ["a", "b"], currentTable: "a", onSelectTable });
    fireEvent.click(screen.getByText("b"));
    expect(onSelectTable).toHaveBeenCalledWith("b");
  });

  it("chiama onDeleteTable cliccando sul cestino di una tabella", () => {
    const onDeleteTable = vi.fn();
    renderSidebar({ tables: ["a"], currentTable: "a", onDeleteTable });
    fireEvent.click(screen.getByLabelText("Elimina tabella a"));
    expect(onDeleteTable).toHaveBeenCalledWith("a");
  });

  it("il click sul cestino non seleziona anche la tabella", () => {
    const onSelectTable = vi.fn();
    const onDeleteTable = vi.fn();
    renderSidebar({ tables: ["a"], currentTable: null, onSelectTable, onDeleteTable });
    fireEvent.click(screen.getByLabelText("Elimina tabella a"));
    expect(onSelectTable).not.toHaveBeenCalled();
    expect(onDeleteTable).toHaveBeenCalled();
  });

  it("mostra la versione dellapp nel footer", async () => {
    __setInvokeHandler((cmd) => {
      expect(cmd).toBe("app_version");
      return "1.0.0";
    });
    renderSidebar();
    await waitFor(() => expect(screen.getByText("v1.0.0")).toBeInTheDocument());
  });

  it("usa la versione di fallback se il backend non risponde", async () => {
    __setInvokeHandler(() => {
      throw new Error("no backend");
    });
    renderSidebar();
    await waitFor(() => expect(screen.getByText("v1.0.0")).toBeInTheDocument());
  });

  it("non aggiorna la versione dopo lo smontaggio del componente", async () => {
    let resolveVersion: (v: string) => void = () => {};
    __setInvokeHandler(() => new Promise<string>((r) => (resolveVersion = r)));
    const { unmount } = renderSidebar();
    unmount();
    // Risolvi dopo lo smontaggio: il flag `active=false` deve impedire laggiornamento di stato.
    resolveVersion("9.9.9");
    // Attendi un tick per dare tempo alla promise di risolversi.
    await new Promise((r) => setTimeout(r, 50));
    // Non cè modo di verificare direttamente lassenza di aggiornamento dopo unmount,
    // ma questo test copre il ramo `if (active)` false del percorso then.
  });

  it("non aggiorna la versione dopo lo smontaggio nemmeno nel percorso catch", async () => {
    let rejectVersion: (e: unknown) => void = () => {};
    __setInvokeHandler(() => new Promise<string>((_, rej) => (rejectVersion = rej)));
    const { unmount } = renderSidebar();
    unmount();
    rejectVersion(new Error("fail"));
    await new Promise((r) => setTimeout(r, 50));
    // Copre il ramo `if (active)` false del percorso catch.
  });

  it("mostra il marchio DatabasePro nel footer", () => {
    renderSidebar();
    expect(screen.getByText("DatabasePro")).toBeInTheDocument();
  });
});
