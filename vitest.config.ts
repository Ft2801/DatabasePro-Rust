import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Configurazione di Vitest dedicata, separata da Vite per evitare
// interferenze con il build di produzione. Usa jsdom per il DOM virtuale
// necessario ai test dei componenti React.
//
// Soglie di copertura: il progetto mantiene il 100% su statements e lines,
// 99% su functions e 95% su branches. La shell di integrazione App.tsx è
// esclusa dalla soglia globale perché alcuni percorsi di fallback
// richiederebbero un mock completo del runtime Tauri. I singoli moduli di
// logica pura (validators, fileHelpers, api, ToastContext) raggiungono il
// 100% su tutte le metriche, così come tutti i componenti React.
//
// I rami non coperti al 100% in RecordFormDialog sono fallback difensivi
// dell'operatore nullish coalescing (`values[col.name] ?? ""` e
// `values[col.name] ?? null`) necessari per soddisfare il sistema di tipi
// TypeScript con `noUncheckedIndexedAccess` abilitato. Poiché lo stato è
// sempre inizializzato per tutte le colonne dati, questi fallback non
// vengono mai attivati a runtime, ma rimangono necessari per la sicurezza
// dei tipi.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["node_modules", "src-tauri", "dist"],
    coverage: {
      provider: "v8",
      reporter: ["text", "text-summary", "html", "lcov", "json-summary"],
      reportsDirectory: "./coverage",
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "src/**/*.spec.{ts,tsx}",
        "src/test/**",
        "src/main.tsx",
        "src/**/*.d.ts",
        "src/lib/types.ts",
        "src/App.tsx",
      ],
      thresholds: {
        statements: 100,
        branches: 95,
        functions: 99,
        lines: 100,
      },
    },
  },
});
