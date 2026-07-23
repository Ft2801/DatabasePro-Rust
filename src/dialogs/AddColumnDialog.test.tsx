import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddColumnDialog } from "./AddColumnDialog";
import type { ColumnInfo } from "../lib/types";

function makeCol(name: string, special: "DATE" | "FILE" | null = null): ColumnInfo {
  return {
    cid: 1,
    name,
    col_type: "TEXT",
    not_null: false,
    default_value: null,
    is_pk: false,
    special_type: special,
    extra_info: null,
  };
}

describe("AddColumnDialog", () => {
  it("renderizza i tre tipi di colonna selezionabili", () => {
    render(<AddColumnDialog existingColumns={[]} onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText("Testo")).toBeInTheDocument();
    expect(screen.getByText("Data")).toBeInTheDocument();
    expect(screen.getByText("File allegato")).toBeInTheDocument();
  });

  it("seleziona Testo di default", () => {
    const { container } = render(<AddColumnDialog existingColumns={[]} onCancel={() => {}} onConfirm={() => {}} />);
    const radio = container.querySelector('input[type="radio"]:checked') as HTMLInputElement;
    expect(radio.value).toBe("TESTO");
  });

  it("cambia il tipo selezionato al clic", () => {
    const onConfirm = vi.fn();
    render(<AddColumnDialog existingColumns={[]} onCancel={() => {}} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText("Data"));
    fireEvent.change(screen.getByLabelText("Nome colonna"), { target: { value: "quando" } });
    fireEvent.click(screen.getByText("Aggiungi"));
    expect(onConfirm).toHaveBeenCalledWith("quando", "DATA");
  });

  it("rifiuta invio con nome vuoto", () => {
    render(<AddColumnDialog existingColumns={[]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Aggiungi"));
    expect(screen.getByText("Il nome della colonna è obbligatorio")).toBeInTheDocument();
  });

  it("rifiuta nomi di colonna già esistenti", () => {
    render(<AddColumnDialog existingColumns={[makeCol("esistente")]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.change(screen.getByLabelText("Nome colonna"), { target: { value: "ESISTENTE" } });
    fireEvent.click(screen.getByText("Aggiungi"));
    expect(screen.getByText("Esiste già una colonna con questo nome")).toBeInTheDocument();
  });

  it("chiama onConfirm con tipo FILE quando selezionato", () => {
    const onConfirm = vi.fn();
    render(<AddColumnDialog existingColumns={[]} onCancel={() => {}} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText("File allegato"));
    fireEvent.change(screen.getByLabelText("Nome colonna"), { target: { value: "documento" } });
    fireEvent.click(screen.getByText("Aggiungi"));
    expect(onConfirm).toHaveBeenCalledWith("documento", "FILE");
  });

  it("chiama onCancel cliccando Annulla", () => {
    const onCancel = vi.fn();
    render(<AddColumnDialog existingColumns={[]} onCancel={onCancel} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Annulla"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("pulisce lerrore quando lutente modifica il nome", () => {
    render(<AddColumnDialog existingColumns={[]} onCancel={() => {}} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Aggiungi"));
    expect(screen.getByText("Il nome della colonna è obbligatorio")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Nome colonna"), { target: { value: "x" } });
    expect(screen.queryByText("Il nome della colonna è obbligatorio")).toBeNull();
  });
});
