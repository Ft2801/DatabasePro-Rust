import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// Pulisce il DOM tra un test e laltro di React Testing Library.
afterEach(() => {
  cleanup();
});

// Mock globale del modulo Tauri: i test devono poter girare fuori dal
// runtime di Tauri, quindi intercettiamo `invoke` con un implementazione
// configurabile da ogni test.
type InvokeHandler = (cmd: string, args?: Record<string, unknown>) => unknown;

let currentHandler: InvokeHandler = () => {
  throw new Error("Nessun handler invoke registrato per questo test");
};

export function __setInvokeHandler(handler: InvokeHandler): void {
  currentHandler = handler;
}

export function __resetInvokeHandler(): void {
  currentHandler = () => {
    throw new Error("Nessun handler invoke registrato per questo test");
  };
}

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise.resolve(currentHandler(cmd, args)),
}));

vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: vi.fn(),
  save: vi.fn(),
}));

vi.mock("@tauri-apps/plugin-opener", () => ({
  openPath: vi.fn(),
}));

/**
 * Estrae il primo elemento di un array non vuoto con un tipo di ritorno
 * privo di `undefined`, da usare al posto di `arr[0]` quando si è già
 * certi (ad es. dopo `screen.getAllByText(...)`, che lancia se non trova
 * corrispondenze) che l'array contenga almeno un elemento. Con
 * `noUncheckedIndexedAccess` attivo, l'indicizzazione diretta restituisce
 * sempre `T | undefined`; questo helper centralizza l'asserzione invece di
 * ripeterla con `!` in ogni test.
 */
export function firstOf<T>(items: readonly T[]): T {
  const [first] = items;
  if (first === undefined) {
    throw new Error("Atteso almeno un elemento nell'array, ma è vuoto");
  }
  return first;
}
