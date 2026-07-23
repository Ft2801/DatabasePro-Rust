import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { __resetInvokeHandler, __setInvokeHandler } from "../test/setup";
import { LoginScreen } from "./LoginScreen";

beforeEach(() => __resetInvokeHandler());

describe("LoginScreen", () => {
  it("renderizza il form con titolo e input", () => {
    render(<LoginScreen onAuthenticated={() => {}} />);
    expect(screen.getByText("Gestione Database")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Inserisci la password")).toBeInTheDocument();
    expect(screen.getByText("Accedi")).toBeInTheDocument();
  });

  it("rifiuta invio con password vuota", () => {
    render(<LoginScreen onAuthenticated={() => {}} />);
    fireEvent.click(screen.getByText("Accedi"));
    expect(screen.getByText("Inserisci la password")).toBeInTheDocument();
  });

  it("chiama onAuthenticated quando la password è corretta", async () => {
    const onAuthenticated = vi.fn();
    __setInvokeHandler(() => true);
    render(<LoginScreen onAuthenticated={onAuthenticated} />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "Admin1" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledTimes(1));
  });

  it("mostra errore e pulisce la password quando sbagliata", async () => {
    __setInvokeHandler(() => false);
    render(<LoginScreen onAuthenticated={() => {}} />);
    const input = screen.getByPlaceholderText("Inserisci la password") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "wrong" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Password non corretta")).toBeInTheDocument());
    expect(input.value).toBe("");
  });

  it("mostra lerrore restituito da invoke", async () => {
    __setInvokeHandler(() => {
      throw new Error("Errore di rete");
    });
    render(<LoginScreen onAuthenticated={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "x" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Errore di rete")).toBeInTheDocument());
  });

  it("mostra il messaggio generico quando invoke lancia un non-Error", async () => {
    __setInvokeHandler(() => {
      throw "stringa errore generica";
    });
    render(<LoginScreen onAuthenticated={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "x" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Errore durante l'accesso")).toBeInTheDocument());
  });

  it("mostra il suggerimento della password predefinita dopo 3 tentativi falliti", async () => {
    __setInvokeHandler(() => false);
    render(<LoginScreen onAuthenticated={() => {}} />);
    const input = screen.getByPlaceholderText("Inserisci la password");
    for (let i = 0; i < 3; i++) {
      fireEvent.change(input, { target: { value: "wrong" + i } });
      fireEvent.click(screen.getByText("Accedi"));
      await waitFor(() => expect(screen.queryByText(/Password non corretta|Inserisci la password/)).not.toBeNull());
    }
    // Dopo 3 tentativi falliti, lutente digita di nuovo: lerrore si pulisce
    // e il suggerimento della password predefinita appare.
    fireEvent.change(input, { target: { value: "x" } });
    await waitFor(() => expect(screen.queryByText(/Password predefinita/)).not.toBeNull());
  });

  it("pulisce lerrore quando lutente modifica la password", async () => {
    __setInvokeHandler(() => false);
    render(<LoginScreen onAuthenticated={() => {}} />);
    const input = screen.getByPlaceholderText("Inserisci la password");
    fireEvent.change(input, { target: { value: "wrong" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Password non corretta")).toBeInTheDocument());
    fireEvent.change(input, { target: { value: "x" } });
    expect(screen.queryByText("Password non corretta")).toBeNull();
  });

  it("cambia letichetta del pulsante durante il caricamento", async () => {
    let resolveLogin: (v: boolean) => void = () => {};
    __setInvokeHandler(() => new Promise<boolean>((r) => (resolveLogin = r)));
    render(<LoginScreen onAuthenticated={() => {}} />);
    fireEvent.change(screen.getByPlaceholderText("Inserisci la password"), { target: { value: "x" } });
    fireEvent.click(screen.getByText("Accedi"));
    await waitFor(() => expect(screen.getByText("Verifica in corso...")).toBeInTheDocument());
    resolveLogin(false);
    await waitFor(() => expect(screen.getByText("Accedi")).toBeInTheDocument());
  });
});
