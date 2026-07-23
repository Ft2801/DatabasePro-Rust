import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./ConfirmDialog";

describe("ConfirmDialog", () => {
  it("renderizza titolo e messaggio", () => {
    render(<ConfirmDialog title="Elimina" message="Sei sicuro?" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText("Elimina")).toBeInTheDocument();
    expect(screen.getByText("Sei sicuro?")).toBeInTheDocument();
  });

  it("usa illetichetta di conferma predefinita", () => {
    render(<ConfirmDialog title="T" message="m" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText("Conferma")).toBeInTheDocument();
  });

  it("usa illetichetta di conferma personalizzata", () => {
    render(<ConfirmDialog title="T" message="m" confirmLabel="Procedi" onCancel={() => {}} onConfirm={() => {}} />);
    expect(screen.getByText("Procedi")).toBeInTheDocument();
  });

  it("chiama onCancel cliccando Annulla", () => {
    const onCancel = vi.fn();
    render(<ConfirmDialog title="T" message="m" onCancel={onCancel} onConfirm={() => {}} />);
    fireEvent.click(screen.getByText("Annulla"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("chiama onConfirm cliccando il pulsante di conferma", () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog title="T" message="m" onCancel={() => {}} onConfirm={onConfirm} />);
    fireEvent.click(screen.getByText("Conferma"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("in modalità danger usa il pulsante di pericolo", () => {
    const { container } = render(
      <ConfirmDialog title="T" message="m" danger onCancel={() => {}} onConfirm={() => {}} />,
    );
    const dangerBtn = container.querySelector(".btn-danger");
    expect(dangerBtn).not.toBeNull();
  });
});
