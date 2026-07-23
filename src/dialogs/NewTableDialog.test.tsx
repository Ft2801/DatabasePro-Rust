import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NewTableDialog } from "./NewTableDialog";

describe("NewTableDialog", () => {
  it("renderizza il campo nome tabella e una colonna di default", () => {
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByLabelText("Nome tabella")).toBeInTheDocument();
    expect(screen.getAllByPlaceholderText("Nome colonna")).toHaveLength(1);
  });

  it("aggiunge una colonna cliccando su Aggiungi colonna", () => {
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Aggiungi colonna"));
    expect(screen.getAllByPlaceholderText("Nome colonna")).toHaveLength(2);
  });

  it("rimuove una colonna cliccando sulla X", () => {
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Aggiungi colonna"));
    const removeBtns = screen.getAllByLabelText("Rimuovi colonna");
    expect(removeBtns).toHaveLength(2);
    const secondRemoveBtn = removeBtns[1];
    if (secondRemoveBtn === undefined) {
      throw new Error("Atteso un secondo pulsante 'Rimuovi colonna'");
    }
    fireEvent.click(secondRemoveBtn);
    expect(screen.getAllByPlaceholderText("Nome colonna")).toHaveLength(1);
  });

  it("non permette di rimuovere lultima colonna", () => {
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={() => {}} />);
    const removeBtn = screen.getByLabelText("Rimuovi colonna");
    expect(removeBtn).toBeDisabled();
  });

  it("rifiuta invio con nome vuoto", () => {
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Crea tabella"));
    expect(screen.getByText("Il nome della tabella è obbligatorio")).toBeInTheDocument();
  });

  it("rifiuta invio se esiste già una tabella con lo stesso nome (case-insensitive)", () => {
    render(<NewTableDialog existingTables={["Clienti"]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.change(screen.getByLabelText("Nome tabella"), { target: { value: "CLIENTI" } });
    fireEvent.click(screen.getByText("Crea tabella"));
    expect(screen.getByText("Esiste già una tabella con questo nome")).toBeInTheDocument();
  });

  it("rifiuta invio se nessuna colonna ha un nome", () => {
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.change(screen.getByLabelText("Nome tabella"), { target: { value: "nuova" } });
    fireEvent.click(screen.getByText("Crea tabella"));
    expect(screen.getByText("Aggiungi almeno una colonna")).toBeInTheDocument();
  });

  it("rifiuta colonne con nomi duplicati", () => {
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.change(screen.getByLabelText("Nome tabella"), { target: { value: "t" } });
    fireEvent.click(screen.getByText("Aggiungi colonna"));
    const inputs = screen.getAllByPlaceholderText("Nome colonna");
    const firstInput = inputs[0];
    const secondInput = inputs[1];
    if (firstInput === undefined || secondInput === undefined) {
      throw new Error("Attesi almeno due input 'Nome colonna'");
    }
    fireEvent.change(firstInput, { target: { value: "col" } });
    fireEvent.change(secondInput, { target: { value: "col" } });
    fireEvent.click(screen.getByText("Crea tabella"));
    expect(screen.getByText("I nomi delle colonne devono essere univoci")).toBeInTheDocument();
  });

  it("chiama onConfirm con nome e colonne validi", () => {
    const onConfirm = vi.fn();
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText("Nome tabella"), { target: { value: "persone" } });
    fireEvent.change(screen.getByPlaceholderText("Nome colonna"), { target: { value: "nome" } });
    fireEvent.click(screen.getByText("Crea tabella"));
    expect(onConfirm).toHaveBeenCalledWith("persone", [{ name: "nome", kind: "TESTO" }]);
  });

  it("cambia il tipo di una colonna", () => {
    const onConfirm = vi.fn();
    render(<NewTableDialog existingTables={[]} onCancel={() => {}} onConfirm={onConfirm} />);
    fireEvent.change(screen.getByLabelText("Nome tabella"), { target: { value: "eventi" } });
    fireEvent.change(screen.getByPlaceholderText("Nome colonna"), { target: { value: "quando" } });
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "DATA" } });
    fireEvent.click(screen.getByText("Crea tabella"));
    expect(onConfirm).toHaveBeenCalledWith("eventi", [{ name: "quando", kind: "DATA" }]);
  });

  it("chiama onCancel cliccando Annulla", () => {
    const onCancel = vi.fn();
    render(<NewTableDialog existingTables={[]} onCancel={onCancel} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Annulla"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
