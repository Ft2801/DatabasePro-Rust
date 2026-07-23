import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetInvokeHandler, __setInvokeHandler } from "../test/setup";
import { ChangePasswordDialog } from "./ChangePasswordDialog";
import { ToastProvider } from "../lib/ToastContext";

beforeEach(() => __resetInvokeHandler());

function renderDialog(props?: Partial<{ onCancel: () => void; onSuccess: () => void }>) {
  const onCancel = props?.onCancel ?? vi.fn();
  const onSuccess = props?.onSuccess ?? vi.fn();
  return {
    onCancel,
    onSuccess,
    ...render(
      <ToastProvider>
        <ChangePasswordDialog onCancel={onCancel} onSuccess={onSuccess} />
      </ToastProvider>,
    ),
  };
}

describe("ChangePasswordDialog", () => {
  it("renderizza i tre campi password", () => {
    renderDialog();
    expect(screen.getByLabelText("Password attuale")).toBeInTheDocument();
    expect(screen.getByLabelText("Nuova password")).toBeInTheDocument();
    expect(screen.getByLabelText("Conferma nuova password")).toBeInTheDocument();
  });

  it("rifiuta invio con password attuale vuota", () => {
    const { getByText } = renderDialog();
    fireEvent.click(getByText("Aggiorna password"));
    expect(screen.getByText("Inserisci la password attuale")).toBeInTheDocument();
  });

  it("rifiuta nuova password non conforme alla policy", () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "old" } });
    fireEvent.change(screen.getByLabelText("Nuova password"), { target: { value: "abc" } });
    fireEvent.click(screen.getByText("Aggiorna password"));
    expect(screen.getByText(/almeno 4 caratteri/)).toBeInTheDocument();
  });

  it("rifiuta nuova password senza cifra", () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "old" } });
    fireEvent.change(screen.getByLabelText("Nuova password"), { target: { value: "password" } });
    fireEvent.click(screen.getByText("Aggiorna password"));
    expect(screen.getByText(/almeno una lettera e un numero/)).toBeInTheDocument();
  });

  it("rifiuta quando le password non coincidono", () => {
    renderDialog();
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "old1" } });
    fireEvent.change(screen.getByLabelText("Nuova password"), { target: { value: "newpass1" } });
    fireEvent.change(screen.getByLabelText("Conferma nuova password"), { target: { value: "different1" } });
    fireEvent.click(screen.getByText("Aggiorna password"));
    expect(screen.getByText("Le password non coincidono")).toBeInTheDocument();
  });

  it("chiama auth_change_password e onSuccess quando tutto è valido", async () => {
    const handler = vi.fn().mockResolvedValue(undefined);
    __setInvokeHandler((cmd) => {
      if (cmd === "auth_change_password") {
        handler();
        return undefined;
      }
      return undefined;
    });
    const { onSuccess } = renderDialog();
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "Old1" } });
    fireEvent.change(screen.getByLabelText("Nuova password"), { target: { value: "Newpass1" } });
    fireEvent.change(screen.getByLabelText("Conferma nuova password"), { target: { value: "Newpass1" } });
    fireEvent.click(screen.getByText("Aggiorna password"));
    await waitFor(() => expect(handler).toHaveBeenCalled());
    await waitFor(() => expect(onSuccess).toHaveBeenCalled());
  });

  it("mostra lerrore restituito dal backend", async () => {
    __setInvokeHandler(() => {
      throw new Error("Password attuale errata");
    });
    renderDialog();
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "Old1" } });
    fireEvent.change(screen.getByLabelText("Nuova password"), { target: { value: "Newpass1" } });
    fireEvent.change(screen.getByLabelText("Conferma nuova password"), { target: { value: "Newpass1" } });
    fireEvent.click(screen.getByText("Aggiorna password"));
    await waitFor(() => expect(screen.getByText("Password attuale errata")).toBeInTheDocument());
  });

  it("mostra il messaggio generico quando il backend lancia un non-Error", async () => {
    __setInvokeHandler(() => {
      throw "errore stringa";
    });
    renderDialog();
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "Old1" } });
    fireEvent.change(screen.getByLabelText("Nuova password"), { target: { value: "Newpass1" } });
    fireEvent.change(screen.getByLabelText("Conferma nuova password"), { target: { value: "Newpass1" } });
    fireEvent.click(screen.getByText("Aggiorna password"));
    await waitFor(() => expect(screen.getByText("Errore durante il cambio password")).toBeInTheDocument());
  });

  it("pulisce lerrore quando lutente modifica un campo", () => {
    renderDialog();
    fireEvent.click(screen.getByText("Aggiorna password"));
    expect(screen.getByText("Inserisci la password attuale")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Password attuale"), { target: { value: "x" } });
    expect(screen.queryByText("Inserisci la password attuale")).toBeNull();
  });

  it("chiama onCancel cliccando su Annulla", () => {
    const onCancel = vi.fn();
    renderDialog({ onCancel });
    fireEvent.click(screen.getByText("Annulla"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
