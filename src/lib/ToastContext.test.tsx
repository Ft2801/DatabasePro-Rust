import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "./ToastContext";
import { ToastStack } from "../components/ToastStack";
import { firstOf } from "../test/setup";

function renderWithProvider() {
  return renderHook(() => useToast(), { wrapper: ({ children }) => <ToastProvider>{children}</ToastProvider> });
}

describe("ToastContext", () => {
  it("mostra un toast quando showToast viene chiamato", () => {
    const { result } = renderWithProvider();
    act(() => {
      result.current.showToast("Salvataggio completato", "success");
    });
    expect(result.current.toasts).toHaveLength(1);
    expect(firstOf(result.current.toasts).text).toBe("Salvataggio completato");
    expect(firstOf(result.current.toasts).kind).toBe("success");
  });

  it("usare useToast senza provider solleva un errore", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useToast())).toThrow(/ToastProvider/);
    spy.mockRestore();
  });

  it("dismissToast rimuove il toast per id", () => {
    const { result } = renderWithProvider();
    act(() => {
      result.current.showToast("Uno", "info");
    });
    const id = firstOf(result.current.toasts).id;
    act(() => {
      result.current.dismissToast(id);
    });
    expect(result.current.toasts).toHaveLength(0);
  });

  it("il toast scompare automaticamente dopo il timeout", () => {
    vi.useFakeTimers();
    const { result } = renderWithProvider();
    act(() => {
      result.current.showToast("Transitorio", "info");
    });
    expect(result.current.toasts).toHaveLength(1);
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(result.current.toasts).toHaveLength(0);
    vi.useRealTimers();
  });

  it("il tipo di toast di default è info", () => {
    const { result } = renderWithProvider();
    act(() => {
      result.current.showToast("Senza tipo");
    });
    expect(firstOf(result.current.toasts).kind).toBe("info");
  });

  it("mostra più toast contemporaneamente", () => {
    const { result } = renderWithProvider();
    act(() => {
      result.current.showToast("A", "success");
      result.current.showToast("B", "error");
      result.current.showToast("C", "info");
    });
    expect(result.current.toasts).toHaveLength(3);
  });

  it("ogni toast ha un id univoco", () => {
    const { result } = renderWithProvider();
    act(() => {
      result.current.showToast("A");
      result.current.showToast("B");
    });
    const [first, second] = result.current.toasts;
    if (first === undefined || second === undefined) {
      throw new Error("Attesi almeno due toast");
    }
    expect(first.id).not.toBe(second.id);
  });

  it("il toast è renderizzato nel DOM tramite ToastProvider", async () => {
    function Consumer() {
      const { showToast } = useToast();
      return (
        <button type="button" onClick={() => showToast("Click!", "success")}>
          fire
        </button>
      );
    }
    render(
      <ToastProvider>
        <Consumer />
        <ToastStack />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByText("fire"));
    await waitFor(() => expect(screen.getByText("Click!")).toBeInTheDocument());
  });
});
