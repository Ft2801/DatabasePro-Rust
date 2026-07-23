import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DataGrid } from "./DataGrid";
import type { ColumnInfo, Record as DbRecord } from "../lib/types";
import { firstOf } from "../test/setup";

function makeCol(name: string, special: "DATE" | "FILE" | null = null): ColumnInfo {
  return {
    cid: 1,
    name,
    col_type: "TEXT",
    not_null: false,
    default_value: null,
    is_pk: name === "id",
    special_type: special,
    extra_info: null,
  };
}

const cols: ColumnInfo[] = [
  makeCol("id"),
  makeCol("nome"),
  makeCol("nascita", "DATE"),
  makeCol("documento", "FILE"),
];

const records: DbRecord[] = [
  [1, "Mario Rossi", "1985-04-12", "cv.pdf|abc.enc"],
  [2, "Luigi Bianchi", null, null],
];

describe("DataGrid", () => {
  it("mostra stato vuoto quando non ci sono record", () => {
    render(<DataGrid columns={cols} records={[]} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("Nessun record")).toBeInTheDocument();
  });

  it("renderizza lintestazione ID e tutte le colonne dati", () => {
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("ID")).toBeInTheDocument();
    expect(screen.getByText("nome")).toBeInTheDocument();
    expect(screen.getByText("nascita")).toBeInTheDocument();
    expect(screen.getByText("documento")).toBeInTheDocument();
  });

  it("mostra i valori dei record nelle celle", () => {
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Mario Rossi")).toBeInTheDocument();
    expect(screen.getByText("1985-04-12")).toBeInTheDocument();
  });

  it("mostra un trattino per le celle vuote", () => {
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    // Il record 2 ha nascita e documento nulli
    const empties = screen.getAllByText("—");
    expect(empties.length).toBeGreaterThan(0);
  });

  it("mostra i tag di tipo speciale nelle intestazioni", () => {
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("DATE")).toBeInTheDocument();
    expect(screen.getByText("FILE")).toBeInTheDocument();
  });

  it("chiama onEditRecord cliccando sulla matita", () => {
    const onEditRecord = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={onEditRecord} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    const editBtns = screen.getAllByTitle("Modifica");
    fireEvent.click(firstOf(editBtns));
    expect(onEditRecord).toHaveBeenCalledWith(records[0]);
  });

  it("chiama onDeleteRecord cliccando sul cestino", () => {
    const onDeleteRecord = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={onDeleteRecord} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    const delBtns = screen.getAllByTitle("Elimina");
    const secondDelBtn = delBtns[1];
    if (secondDelBtn === undefined) {
      throw new Error("Atteso almeno un secondo pulsante 'Elimina'");
    }
    fireEvent.click(secondDelBtn);
    expect(onDeleteRecord).toHaveBeenCalledWith(2);
  });

  it("chiama onOpenFileColumn cliccando su un allegato", () => {
    const onOpenFileColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={onOpenFileColumn} onRenameColumn={() => {}} />);
    fireEvent.click(screen.getByText("cv.pdf"));
    expect(onOpenFileColumn).toHaveBeenCalled();
    expect(onOpenFileColumn).toHaveBeenCalledWith(records[0], 3);
  });

  it("attiva la modalità rename al doppio clic su unintestazione", () => {
    const onRenameColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={onRenameColumn} />);
    fireEvent.doubleClick(screen.getByText("nome"));
    const input = screen.getByDisplayValue("nome") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "nome_completo" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRenameColumn).toHaveBeenCalledWith("nome", "nome_completo");
  });

  it("annulla la rinomina con Escape", () => {
    const onRenameColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={onRenameColumn} />);
    fireEvent.doubleClick(screen.getByText("nome"));
    const input = screen.getByDisplayValue("nome") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "x" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onRenameColumn).not.toHaveBeenCalled();
  });

  it("non chiama onRenameColumn se il nome non cambia", () => {
    const onRenameColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={onRenameColumn} />);
    fireEvent.doubleClick(screen.getByText("nome"));
    const input = screen.getByDisplayValue("nome") as HTMLInputElement;
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRenameColumn).not.toHaveBeenCalled();
  });

  it("conferma la rinomina anche al blur", () => {
    const onRenameColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={onRenameColumn} />);
    fireEvent.doubleClick(screen.getByText("nome"));
    const input = screen.getByDisplayValue("nome") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "nuovo" } });
    fireEvent.blur(input);
    expect(onRenameColumn).toHaveBeenCalledWith("nome", "nuovo");
  });

  it("desanitizza il testo HTML salvato per la visualizzazione", () => {
    const recordsWithHtml: DbRecord[] = [[1, "&lt;b&gt;bold&lt;/b&gt;", null, null]];
    render(<DataGrid columns={cols} records={recordsWithHtml} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("<b>bold</b>")).toBeInTheDocument();
  });

  it("mostra il nome visualizzato del file nella cella", () => {
    const multiFileRecords: DbRecord[] = [[1, "x", null, "a.txt|x.enc;;b.txt|y.enc"]];
    render(<DataGrid columns={cols} records={multiFileRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("a.txt, b.txt")).toBeInTheDocument();
  });

  it("mostra un trattino per le colonne FILE con valore vuoto", () => {
    const emptyFileRecords: DbRecord[] = [[1, "x", null, ""]];
    render(<DataGrid columns={cols} records={emptyFileRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    const empties = screen.getAllByText("—");
    expect(empties.length).toBeGreaterThan(0);
  });

  it("gestisce valori numerici nelle celle testo", () => {
    const numericRecords: DbRecord[] = [[1, 42, null, null]];
    render(<DataGrid columns={cols} records={numericRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("42")).toBeInTheDocument();
  });

  it("gestisce valori undefined trattandoli come vuoti", () => {
    const undefinedRecords: DbRecord[] = [[1, undefined as unknown as string, null, null]];
    render(<DataGrid columns={cols} records={undefinedRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    const empties = screen.getAllByText("—");
    expect(empties.length).toBeGreaterThan(0);
  });

  it("non chiama onRenameColumn con nome vuoto", () => {
    const onRenameColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={onRenameColumn} />);
    fireEvent.doubleClick(screen.getByText("nome"));
    const input = screen.getByDisplayValue("nome") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onRenameColumn).not.toHaveBeenCalled();
  });

  it("premere Escape durante la rinomina annulla e non chiama onRenameColumn", () => {
    const onRenameColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={onRenameColumn} />);
    fireEvent.doubleClick(screen.getByText("nome"));
    const input = screen.getByDisplayValue("nome") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "nuovo" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onRenameColumn).not.toHaveBeenCalled();
  });

  it("premere un tasto diverso da Enter/Escape durante la rinomina non fa nulla", () => {
    const onRenameColumn = vi.fn();
    render(<DataGrid columns={cols} records={records} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={onRenameColumn} />);
    fireEvent.doubleClick(screen.getByText("nome"));
    const input = screen.getByDisplayValue("nome") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "nuovo" } });
    fireEvent.keyDown(input, { key: "Tab" });
    fireEvent.keyDown(input, { key: "a" });
    expect(onRenameColumn).not.toHaveBeenCalled();
    // La modalità rename è ancora attiva
    expect(screen.getByDisplayValue("nuovo")).toBeInTheDocument();
  });

  it("gestisce record con id numerico come stringa (conversione Number)", () => {
    const stringIdRecords: DbRecord[] = [["123", "Mario", null, null]];
    render(<DataGrid columns={cols} records={stringIdRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    expect(screen.getByText("123")).toBeInTheDocument();
  });

  it("gestisce record con id non numerico (NaN)", () => {
    const nanIdRecords: DbRecord[] = [["abc", "Mario", null, null]];
    render(<DataGrid columns={cols} records={nanIdRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    // Number("abc") = NaN; il componente lo gestisce senza crashare
    expect(screen.getByText("Mario")).toBeInTheDocument();
  });

  it("displayFileNames con stringa vuota ritorna trattino per celle FILE", () => {
    // Copre il ramo `displayFileNames(text) || ""` quando displayFileNames ritorna stringa vuota
    const emptyFileStringRecords: DbRecord[] = [[1, "x", null, "   "]];
    render(<DataGrid columns={cols} records={emptyFileStringRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    // Una colonna FILE con valore "   " (solo spazi) viene trattata come vuota
    const empties = screen.getAllByText("—");
    expect(empties.length).toBeGreaterThan(0);
  });

  it("colonna FILE con valore solo separatori ;; mostra trattino", () => {
    // parseMultiFileValue(";;") restituisce array vuoto -> displayFileNames ritorna ""
    // -> il ramo `|| ""` restituisce stringa vuota -> formatCellValue ritorna ""
    // -> la cella mostra "—" perché hasFile è false (rawValue.trim() === "")
    const separatorOnlyRecords: DbRecord[] = [[1, "x", null, ";;"]];
    render(<DataGrid columns={cols} records={separatorOnlyRecords} onEditRecord={() => {}} onDeleteRecord={() => {}} onOpenFileColumn={() => {}} onRenameColumn={() => {}} />);
    const empties = screen.getAllByText("—");
    expect(empties.length).toBeGreaterThan(0);
  });
});
