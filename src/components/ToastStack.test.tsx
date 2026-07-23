import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ToastProvider, useToast } from "../lib/ToastContext";
import { ToastStack } from "./ToastStack";

function fire(message: string, kind: "success" | "error" | "info" = "info") {
  return (
    <ToastProvider>
      <FireButton message={message} kind={kind} />
      <ToastStack />
    </ToastProvider>
  );
}

function FireButton({ message, kind }: { message: string; kind: "success" | "error" | "info" }) {
  const { showToast } = useToast();
  return (
    <button type="button" onClick={() => showToast(message, kind)}>
      fire
    </button>
  );
}

describe("ToastStack", () => {
  it("non renderizza nulla quando non ci sono toast", () => {
    const { container } = render(
      <ToastProvider>
        <ToastStack />
      </ToastProvider>,
    );
    expect(container.querySelector(".toast-stack")).toBeNull();
  });

  it("mostra il toast success", () => {
    render(fire("Salvato", "success"));
    fireEvent.click(screen.getByText("fire"));
    expect(screen.getByText("Salvato")).toBeInTheDocument();
    expect(screen.getByText("Salvato").closest(".toast")).toHaveClass("toast-success");
  });

  it("mostra il toast error", () => {
    render(fire("Errore", "error"));
    fireEvent.click(screen.getByText("fire"));
    expect(screen.getByText("Errore").closest(".toast")).toHaveClass("toast-error");
  });

  it("mostra il toast info", () => {
    render(fire("Info", "info"));
    fireEvent.click(screen.getByText("fire"));
    expect(screen.getByText("Info").closest(".toast")).toHaveClass("toast-info");
  });

  it("chiude il toast cliccando sulla X", () => {
    render(fire("Chiudimi", "info"));
    fireEvent.click(screen.getByText("fire"));
    fireEvent.click(screen.getByLabelText("Chiudi notifica"));
    expect(screen.queryByText("Chiudimi")).toBeNull();
  });

  it("mostra più toast simultaneamente", () => {
    render(
      <ToastProvider>
        <FireButton message="A" kind="success" />
        <FireButton message="B" kind="error" />
        <FireButton message="C" kind="info" />
        <ToastStack />
      </ToastProvider>,
    );
    // Renderizza tre bottoni tutti con testo "fire" - usiamo getAllByText
    const buttons = screen.getAllByText("fire");
    buttons.forEach((b) => fireEvent.click(b));
    expect(screen.getByText("A")).toBeInTheDocument();
    expect(screen.getByText("B")).toBeInTheDocument();
    expect(screen.getByText("C")).toBeInTheDocument();
  });

  it("ha lattribute aria-live per accessibilità", () => {
    render(fire("x", "info"));
    fireEvent.click(screen.getByText("fire"));
    const stack = screen.getByRole("status");
    expect(stack).toHaveAttribute("aria-live", "polite");
  });
});
