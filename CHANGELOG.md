# Changelog

Tutti i cambiamenti rilevanti del progetto sono documentati in questo file.

Il formato è basato su Keep a Changelog (keepachangelog.com) e il progetto
adotta il Semantic Versioning (semver.org).

## 1.0.0

### Sicurezza

- Corretta una vulnerabilità di path traversal nella gestione degli
  allegati. I comandi Tauri read_attachment, open_attachment e
  delete_attachment ricevevano il parametro stored_name come stringa
  arbitraria dal frontend e lo univano direttamente alla directory degli
  allegati senza validazione. Un valore contenente ".." o un percorso
  assoluto poteva potenzialmente raggiungere file al di fuori della
  cartella prevista. È stata introdotta la funzione is_safe_stored_name in
  file_manager.rs, che ammette solo un singolo componente di percorso
  normale (nessun separatore, nessun "..", nessuna radice), applicata in
  read_decrypted, decrypt_to_temp e delete_stored_file. Sono stati
  aggiunti test dedicati per i tentativi di attraversamento del percorso.

### Corretto

- Corretto un test in auth.rs (validate_password_policy) che asseriva
  erroneamente che una password con lettere accentate fosse valida. La
  policy richiede esplicitamente solo caratteri alfanumerici ASCII,
  coerentemente con la stessa regola implementata lato frontend in
  validators.ts, quindi il comportamento corretto è il rifiuto. Il codice
  di produzione era già corretto: solo l'asserzione del test era
  invertita. Il test è stato sostituito con due casi distinti, uno che
  verifica il rifiuto dei caratteri non ASCII e uno che verifica il
  conteggio della lunghezza per caratteri Unicode.
- Aggiunto un test mancante in RecordFormDialog.tsx per il ramo di
  gestione errore eseguito quando la cancellazione fisica immediata di un
  allegato appena caricato fallisce durante la rimozione dal form, prima
  del salvataggio del record.
- Corretti tre punti del codice di produzione (App.tsx, DataGrid.tsx,
  Topbar.tsx) in cui l'accesso diretto a un indice di array restava
  tipizzato come possibilmente indefinito nonostante un controllo di
  lunghezza precedente, oppure in cui un ramo di una funzione non
  restituiva esplicitamente un valore.

### Modificato

- Migrata la configurazione TypeScript alla sintassi richiesta dal
  compilatore in uso: l'opzione baseUrl è stata sostituita con la forma
  equivalente basata su paths relativi, ed è stato aggiunto il modulo di
  tipi del client Vite per il riconoscimento degli import di fogli di
  stile.
- Aggiunta la dipendenza di sviluppo esbuild, ora richiesta esplicitamente
  dalla toolchain di build in uso per la trasformazione del codice in
  fase di minificazione.
- Innalzato il target di build della webview da Safari 13 a Safari 14.1.
  La soglia precedente non è più supportata dalla toolchain di build
  corrente per la trasformazione di alcuni costrutti del linguaggio. La
  nuova soglia resta ampiamente compatibile con le versioni di WKWebView
  fornite dalle versioni di macOS supportate da Tauri.
- Aggiornati i file di test interessati dallo stesso irrigidimento del
  controllo dei tipi su accessi indicizzati, introducendo un supporto
  condiviso in src/test/setup.ts per l'estrazione sicura del primo
  elemento di una collezione nei test.

### Non incluso in questa versione

- La configurazione del progetto (tsconfig.json, tsconfig.node.json,
  tsconfig.test.json) continua a usare intervalli di versione non
  fissati per typescript, vite e le altre dipendenze di build. Eventuali
  major successive di questi strumenti potrebbero richiedere ulteriori
  adeguamenti non ancora presenti in questa versione.
