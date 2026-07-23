import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// Configurazione Vite ottimizzata per lo sviluppo con Tauri:
// porta fissa richiesta dal processo Rust, niente clearScreen per non
// nascondere i log di cargo, e HMR su porta separata quando si esegue
// dentro un host di sviluppo mobile.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  envPrefix: ["VITE_", "TAURI_"],
  build: {
    // safari13 andava in errore con esbuild 0.28+ (usato da Vite 8/Rolldown)
    // sulla transpilazione della destrutturazione: esbuild considera "buggy"
    // il downlevel di questa sintassi per target sotto Safari 14.1/iOS 14.5
    // e ora lo rifiuta esplicitamente invece di generare codice errato
    // (vedi vitejs/vite#22346 ed evanw/esbuild#4436). safari14.1 è la soglia
    // minima esatta che rientra nel range sicuro; resta comunque ben al di
    // sotto della baseline ES2021 che Tauri garantisce su tutte le
    // piattaforme supportate (WKWebView legato alla versione di macOS),
    // quindi non riduce la compatibilità reale dell'app.
    target: process.env.TAURI_ENV_PLATFORM === "windows" ? "chrome105" : "safari14.1",
    minify: !process.env.TAURI_ENV_DEBUG ? "esbuild" : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});
