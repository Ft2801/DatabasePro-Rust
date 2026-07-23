import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Topbar } from "./Topbar";

const baseProps = {
  currentTable: "clienti" as string | null,
  search: "",
  onSearchChange: vi.fn(),
  canUndo: true,
  canRedo: false,
  onUndo: vi.fn(),
  onRedo: vi.fn(),
  onAddColumn: vi.fn(),
  onAddRecord: vi.fn(),
  onImportCsv: vi.fn(),
  onExportCsv: vi.fn(),
  onBackup: vi.fn(),
  onChangePassword: vi.fn(),
  onShowTutorial: vi.fn(),
  syncActive: false,
};

function renderTopbar(overrides: Partial<typeof baseProps> = {}) {
  const props = { ...baseProps, ...overrides };
  // Reimposta i mock per evitare leak tra test
  Object.values(props).forEach((v) => {
    if (typeof v === "function" && "mockClear" in v) (v as ReturnType<typeof vi.fn>).mockClear();
  });
  return { props, ...render(<Topbar {...props} />) };
}

describe("Topbar", () => {
  it("mostra il nome della tabella corrente", () => {
    renderTopbar({ currentTable: "clienti" });
    expect(screen.getByText("clienti")).toBeInTheDocument();
  });

  it("mostra un placeholder quando nessuna tabella è selezionata", () => {
    renderTopbar({ currentTable: null });
    expect(screen.getByText("Seleziona una tabella")).toBeInTheDocument();
  });

  it("mostra lindicatore di cifratura", () => {
    renderTopbar();
    expect(screen.getByText("Cifrato")).toBeInTheDocument();
  });

  it("mostra la barra di ricerca solo quando una tabella è selezionata", () => {
    const { rerender } = renderTopbar({ currentTable: null });
    expect(screen.queryByPlaceholderText("Cerca...")).toBeNull();
    rerender(<Topbar {...baseProps} currentTable="t" />);
    expect(screen.getByPlaceholderText("Cerca...")).toBeInTheDocument();
  });

  it("chiama onSearchChange quando si digita nella barra di ricerca", () => {
    const onSearchChange = vi.fn();
    renderTopbar({ currentTable: "t", onSearchChange });
    fireEvent.change(screen.getByPlaceholderText("Cerca..."), { target: { value: "abc" } });
    expect(onSearchChange).toHaveBeenCalledWith("abc");
  });

  it("chiama onUndo cliccando sul pulsante Annulla", () => {
    const onUndo = vi.fn();
    renderTopbar({ canUndo: true, onUndo });
    fireEvent.click(screen.getByTitle("Annulla"));
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("disabilita il pulsante Annulla quando canUndo è false", () => {
    renderTopbar({ canUndo: false });
    expect(screen.getByTitle("Annulla")).toBeDisabled();
  });

  it("chiama onRedo cliccando sul pulsante Ripristina", () => {
    const onRedo = vi.fn();
    renderTopbar({ canRedo: true, onRedo });
    fireEvent.click(screen.getByTitle("Ripristina"));
    expect(onRedo).toHaveBeenCalledTimes(1);
  });

  it("disabilita il pulsante Ripristina quando canRedo è false", () => {
    renderTopbar({ canRedo: false });
    expect(screen.getByTitle("Ripristina")).toBeDisabled();
  });

  it("mostra i pulsanti + Colonna, Importa CSV, Esporta CSV e + Record quando la tabella è selezionata", () => {
    renderTopbar({ currentTable: "t" });
    expect(screen.getByText("+ Colonna")).toBeInTheDocument();
    expect(screen.getByText("Importa CSV")).toBeInTheDocument();
    expect(screen.getByText("Esporta CSV")).toBeInTheDocument();
    expect(screen.getByText("+ Record")).toBeInTheDocument();
  });

  it("nasconde i pulsanti di azione tabella quando nessuna tabella è selezionata", () => {
    renderTopbar({ currentTable: null });
    expect(screen.queryByText("+ Colonna")).toBeNull();
    expect(screen.queryByText("Importa CSV")).toBeNull();
    expect(screen.queryByText("Esporta CSV")).toBeNull();
    expect(screen.queryByText("+ Record")).toBeNull();
  });

  it("chiama i callback dei pulsanti di azione", () => {
    const onAddColumn = vi.fn();
    const onAddRecord = vi.fn();
    const onImportCsv = vi.fn();
    const onExportCsv = vi.fn();
    const onBackup = vi.fn();
    const onChangePassword = vi.fn();
    const onShowTutorial = vi.fn();
    renderTopbar({
      currentTable: "t",
      onAddColumn,
      onAddRecord,
      onImportCsv,
      onExportCsv,
      onBackup,
      onChangePassword,
      onShowTutorial,
    });
    fireEvent.click(screen.getByText("+ Colonna"));
    fireEvent.click(screen.getByText("Importa CSV"));
    fireEvent.click(screen.getByText("Esporta CSV"));
    fireEvent.click(screen.getByText("+ Record"));
    fireEvent.click(screen.getByTitle("Crea backup"));
    fireEvent.click(screen.getByTitle("Cambia password"));
    fireEvent.click(screen.getByTitle("Guida"));
    expect(onAddColumn).toHaveBeenCalled();
    expect(onAddRecord).toHaveBeenCalled();
    expect(onImportCsv).toHaveBeenCalled();
    expect(onExportCsv).toHaveBeenCalled();
    expect(onBackup).toHaveBeenCalled();
    expect(onChangePassword).toHaveBeenCalled();
    expect(onShowTutorial).toHaveBeenCalled();
  });

  it("attiva lanimazione pulse quando syncActive è true", () => {
    const { container } = renderTopbar({ syncActive: true });
    const indicator = container.querySelector(".sync-indicator");
    expect(indicator?.className).toContain("sync-indicator-active");
  });

  it("lindicatore pulse viene resettato dopo il timeout", () => {
    vi.useFakeTimers();
    const { container } = renderTopbar({ syncActive: true });
    const indicator = container.querySelector(".sync-indicator");
    expect(indicator?.className).toContain("sync-indicator-active");
    act(() => {
      vi.advanceTimersByTime(900);
    });
    const indicatorAfter = container.querySelector(".sync-indicator");
    expect(indicatorAfter?.className).not.toContain("sync-indicator-active");
    vi.useRealTimers();
  });

  it("il cleanup del timeout viene chiamato allo smontaggio", () => {
    vi.useFakeTimers();
    const clearSpy = vi.spyOn(window, "clearTimeout");
    const { unmount } = renderTopbar({ syncActive: true });
    unmount();
    expect(clearSpy).toHaveBeenCalled();
    vi.useRealTimers();
  });

  it("non attiva pulse quando syncActive è false", () => {
    const { container } = renderTopbar({ syncActive: false });
    const indicator = container.querySelector(".sync-indicator");
    expect(indicator?.className).not.toContain("sync-indicator-active");
  });
});
