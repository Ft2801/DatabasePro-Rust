import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TutorialDialog } from "./TutorialDialog";

describe("TutorialDialog", () => {
  it("renderizza il titolo e tutte le sezioni", () => {
    render(<TutorialDialog onClose={() => {}} />);
    expect(screen.getByText("Guida all'applicazione")).toBeInTheDocument();
    expect(screen.getByText("Gestione tabelle")).toBeInTheDocument();
    expect(screen.getByText("Visualizzazione dati")).toBeInTheDocument();
    expect(screen.getByText("Gestione record")).toBeInTheDocument();
    expect(screen.getByText("Gestione colonne")).toBeInTheDocument();
    expect(screen.getByText("Annulla e ripristina")).toBeInTheDocument();
    expect(screen.getByText("Sicurezza")).toBeInTheDocument();
    expect(screen.getByText("Importa ed esporta")).toBeInTheDocument();
  });

  it("mostra gli item di ogni sezione", () => {
    render(<TutorialDialog onClose={() => {}} />);
    expect(screen.getByText(/Nella barra laterale sinistra/)).toBeInTheDocument();
    expect(screen.getByText(/crittografia AES-256-GCM/)).toBeInTheDocument();
    expect(screen.getByText(/Scorciatoia da tastiera/)).toBeInTheDocument();
  });

  it("chiama onClose cliccando il pulsante Chiudi", () => {
    const onClose = vi.fn();
    render(<TutorialDialog onClose={onClose} />);
    fireEvent.click(screen.getByText("Chiudi"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("chiama onClose cliccando sulla X in alto a destra", () => {
    const onClose = vi.fn();
    render(<TutorialDialog onClose={onClose} />);
    fireEvent.click(screen.getByLabelText("Chiudi"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("chiama onClose premendo Escape", () => {
    const onClose = vi.fn();
    render(<TutorialDialog onClose={onClose} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
