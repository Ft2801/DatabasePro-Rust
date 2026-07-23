import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Modal } from "./Modal";

describe("Modal", () => {
  it("renderizza il titolo e il contenuto", () => {
    render(
      <Modal title="Conferma" onClose={() => {}}>
        <p>Contenuto del modale</p>
      </Modal>,
    );
    expect(screen.getByText("Conferma")).toBeInTheDocument();
    expect(screen.getByText("Contenuto del modale")).toBeInTheDocument();
  });

  it("renderizza il footer quando fornito", () => {
    render(
      <Modal title="T" onClose={() => {}} footer={<button type="button">OK</button>}>
        body
      </Modal>,
    );
    expect(screen.getByText("OK")).toBeInTheDocument();
  });

  it("chiama onClose quando si clicca sul pulsante di chiusura", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        body
      </Modal>,
    );
    fireEvent.click(screen.getByLabelText("Chiudi"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("chiama onClose quando si preme Escape", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        body
      </Modal>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("non chiama onClose quando si preme un tasto diverso da Escape", () => {
    const onClose = vi.fn();
    render(
      <Modal title="T" onClose={onClose}>
        body
      </Modal>,
    );
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.keyDown(window, { key: "a" });
    fireEvent.keyDown(window, { key: "Tab" });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("chiama onClose quando si clicca sulloverlay", () => {
    const onClose = vi.fn();
    const { container } = render(
      <Modal title="T" onClose={onClose}>
        body
      </Modal>,
    );
    const overlay = container.querySelector(".modal-overlay") as HTMLElement;
    fireEvent.mouseDown(overlay, { target: overlay });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("non chiama onClose quando si clicca sul pannello", () => {
    const onClose = vi.fn();
    const { container } = render(
      <Modal title="T" onClose={onClose}>
        body
      </Modal>,
    );
    const panel = container.querySelector(".modal-panel") as HTMLElement;
    fireEvent.mouseDown(panel, { target: panel });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("applica la larghezza personalizzata", () => {
    const { container } = render(
      <Modal title="T" onClose={() => {}} width={600}>
        body
      </Modal>,
    );
    const panel = container.querySelector(".modal-panel") as HTMLElement;
    expect(panel.style.width).toBe("600px");
  });

  it("rimuove il listener Escape alla disattivazione (unmount)", () => {
    const onClose = vi.fn();
    const { unmount } = render(
      <Modal title="T" onClose={onClose}>
        body
      </Modal>,
    );
    unmount();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
  });
});
