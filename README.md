# DatabasePro

Versione 1.0.0.

Applicazione desktop per la gestione di database SQLite cifrati, con
tabelle e colonne definibili dall'utente, allegati cifrati, undo e redo,
importazione ed esportazione CSV.

Stack tecnico: Tauri 2, Rust, React 19, TypeScript, Vite, Vitest.

## Indice

- Panoramica
- Caratteristiche
- Architettura
- Requisiti
- Installazione
- Avvio in sviluppo
- Build di produzione
- Sicurezza
- Scorciatoie da tastiera
- Test
- Copertura
- Struttura del progetto
- Qualità del codice
- Licenza

## Panoramica

DatabasePro è un'applicazione desktop sviluppata con Tauri 2, Rust, React e
TypeScript che permette di gestire database SQLite cifrati con AES 256 in
modalità GCM. Il progetto è pensato per scenari in cui è necessario
memorizzare dati strutturati in modo sicuro: ogni tabella, colonna e
record è definito dall'utente, e tutti gli allegati sono cifrati
singolarmente su disco.

L'autenticazione è basata su password con derivazione PBKDF2 HMAC SHA256 a
200000 iterazioni e confronto a tempo costante, mentre il database SQLite
viene mantenuto cifrato a riposo e decifrato in un file temporaneo solo
durante l'uso attivo.

## Caratteristiche

- Creazione ed eliminazione di tabelle con colonne definite dall'utente.
- Tre tipi di colonna: testo libero, data nel formato AAAA MM GG, file
  allegato.
- Allegati multipli per record, cifrati singolarmente con nomi casuali.
- Rinomina delle colonne tramite doppio clic sull'intestazione.
- Ricerca testuale istantanea su tutti i campi della tabella corrente, con
  escape letterale dei caratteri jolly percentuale e underscore.
- Annulla e ripristina fino a 3 operazioni di inserimento, modifica ed
  eliminazione.
- Importazione ed esportazione di tabelle in formato CSV.
- Backup su richiesta del database cifrato, con timestamp.
- Cifratura a riposo AES 256 GCM con chiavi generate casualmente e
  conservate in file separati con permessi ristretti.
- Indicatore di stato della cifratura sempre visibile nella barra
  superiore.

## Architettura

Il progetto segue la struttura canonica di un'applicazione Tauri 2:

- Frontend in React e TypeScript, gestito da Vite. Comunica con il
  backend esclusivamente attraverso il comando invoke di Tauri.
- Backend in Rust, organizzato in moduli: crittografia, autenticazione,
  gestione del database SQLite, gestione degli allegati, configurazione,
  stato applicativo e comandi Tauri.
- Stato condiviso tramite State<AppState> con mutex separati per il
  database, la chiave degli allegati e lo stato di autenticazione.

Il database SQLite viene gestito con un file cifrato con estensione enc su
disco. Ad ogni apertura viene decifrato in un file temporaneo, su cui
SQLite lavora normalmente. Ad ogni sincronizzazione o chiusura il file
temporaneo viene ricifrato sopra al file originale e rimosso.

## Requisiti

- Node.js versione 20 o superiore.
- Rust versione 1.85 o superiore (aggiornabile con rustup update).
- Dipendenze di sistema per Tauri secondo la piattaforma:
  - Linux: libwebkit2gtk-4.1-dev, libgtk-3-dev,
    libayatana-appindicator3-dev, librsvg2-dev, patchelf, build-essential,
    curl, wget, file.
  - macOS: Xcode Command Line Tools.
  - Windows: Microsoft Visual Studio C++ Build Tools, WebView2
    (preinstallato su Windows 11 e sulle build recenti di Windows 10).

## Installazione

```bash
git clone <repository-url>
cd DatabasePro
npm install
```

## Avvio in sviluppo

```bash
npm run tauri dev
```

Il comando avvia il server Vite sulla porta 1420 e il processo Rust di
Tauri in modalità debug, con hot reload del frontend.

## Build di produzione

```bash
npm run tauri build
```

Gli artefatti compilati vengono generati in
src-tauri/target/release/bundle nei formati nativi della piattaforma
(msi ed exe su Windows, dmg e app su macOS, deb e AppImage su Linux). Il
profilo di release è ottimizzato per dimensione, con livello di
ottimizzazione orientato alla dimensione, LTO attivo e rimozione dei
simboli di debug.

Il target JavaScript di build per la webview è impostato su Safari 14.1
per le piattaforme non Windows e su Chrome 105 su Windows. La soglia è
scelta per restare compatibile con la toolchain di build in uso e con le
versioni di WKWebView fornite dalle versioni di macOS supportate da
Tauri.

## Sicurezza

### Cifratura dei dati a riposo

Il database SQLite e tutti gli allegati sono cifrati a riposo con AES 256
in modalità GCM, un cifrario che fornisce sia confidenzialità sia
integrità tramite autenticazione dei dati. Il formato del token cifrato
su disco è composto da un nonce di 12 byte seguito dal testo cifrato e da
un tag di autenticazione di 16 byte.

La chiave di cifratura viene generata alla prima esecuzione con il
generatore crittografico sicuro della libreria rand e conservata in un
file separato nella directory dati dell'applicazione, con permessi
ristretti al solo proprietario sui sistemi Unix e attributi nascosto e
sistema su Windows.

Sono utilizzate due chiavi distinte:

- db_key.key per cifrare il file del database SQLite.
- files_key.key per cifrare i singoli allegati.

### Autenticazione

L'accesso all'applicazione è protetto da una password verificata tramite
PBKDF2 HMAC SHA256 con 200000 iterazioni e confronto a tempo costante,
per resistere ad attacchi basati sulla misurazione dei tempi di risposta.

La password predefinita alla prima esecuzione è Admin1 e può essere
cambiata dall'interfaccia. La policy richiede:

- solo caratteri alfanumerici ASCII, lettere e cifre.
- almeno una lettera e almeno una cifra.
- lunghezza minima di quattro caratteri Unicode, contati per carattere e
  non per byte.

Il file di autenticazione viene scritto in modo atomico, tramite file
temporaneo, sincronizzazione su disco e rinomina atomica, per evitare
corruzioni in caso di interruzione durante la scrittura.

### Sanitizzazione degli input

Tutti gli identificatori SQLite, ovvero i nomi di tabelle e colonne,
vengono validati prima dell'uso e sottoposti a quoting con raddoppiamento
delle virgolette. I caratteri di controllo Unicode sono rifiutati. La
ricerca testuale usa la clausola LIKE con escape esplicito, applicando
l'escape ai caratteri jolly percentuale, underscore e al carattere di
escape stesso, per garantire corrispondenza letterale.

Il testo libero immesso dall'utente viene sanitizzato con escape HTML
prima del salvataggio e desanitizzato in fase di visualizzazione, per
prevenire injection nell'interfaccia. I nomi dei file allegati vengono
sanitizzati sostituendo i caratteri separatori del formato interno con
un underscore, per non compromettere il formato multi file salvato nel
database.

### Percorsi degli allegati

I comandi che leggono, aprono o cancellano un allegato validano il nome
del file memorizzato prima di costruire il percorso su disco, accettando
solo un singolo componente di percorso privo di separatori, di riferimenti
al percorso superiore e di radici assolute. Questo impedisce che un nome
di file non atteso possa far risolvere il percorso al di fuori della
cartella degli allegati.

### Limite dimensionale allegati

Gli allegati sono limitati a 100 megabyte ciascuno. Il controllo viene
applicato sia alla cifratura a partire da un percorso file sia alla
cifratura a partire da byte in memoria.

## Scorciatoie da tastiera

| Scorciatoia | Azione |
|-------------|--------|
| Ctrl+Z, su macOS Cmd+Z | Annulla l'ultima operazione |
| Ctrl+Shift+Z, su macOS Cmd+Shift+Z | Ripristina l'operazione annullata |
| Esc | Chiude la finestra di dialogo attiva |

## Test

Il progetto dispone di una suite di test che copre sia il backend Rust
sia il frontend TypeScript.

### Test TypeScript

Eseguire con:

```bash
npm test
```

Oppure in modalità watch:

```bash
npm run test:watch
```

I test TypeScript coprono:

- La libreria di logica pura, composta da validators.ts, fileHelpers.ts,
  api.ts e ToastContext.tsx, con copertura completa.
- I componenti LoginScreen, Sidebar, Topbar, DataGrid, Modal e
  ToastStack, con copertura completa su statements e lines.
- I dialoghi NewTableDialog, AddColumnDialog, RecordFormDialog,
  ChangePasswordDialog, ConfirmDialog e TutorialDialog, con copertura
  completa su statements e lines.
- La shell di integrazione App.tsx, con test di integrazione che
  coprono autenticazione, navigazione tra tabelle, operazioni sui
  record, undo e redo, importazione ed esportazione CSV, allegati,
  ricerca e scorciatoie da tastiera.

I test usano Vitest come runner, la libreria testing-library per React
per i componenti, jsdom come ambiente DOM virtuale e il provider di
copertura v8.

### Test Rust

Eseguire con:

```bash
npm run test:rust
```

Oppure direttamente:

```bash
cd src-tauri
cargo test
```

I test Rust coprono:

- auth.rs: creazione e verifica password, policy di validazione,
  gestione del file mancante o corrotto, idempotenza della funzione di
  inizializzazione della password, tentativi di password non conformi
  alla policy.
- crypto.rs: cifratura e decifratura in memoria e su file, gestione del
  token corrotto, gestione di una chiave di lunghezza errata,
  caricamento o creazione della chiave, cifratura e decifratura in
  formato testuale.
- db.rs: creazione delle tabelle, operazioni sui record, undo e redo per
  inserimento, modifica ed eliminazione, limite dello stack di annulla e
  ripristina a 3 elementi, validazione degli identificatori, quoting,
  escape della clausola LIKE, ricerca con corrispondenza letterale,
  importazione ed esportazione CSV, gestione di colonne mancanti nel
  file CSV, backup cifrato, pulizia dei metadati dopo l'eliminazione di
  una tabella.
- file_manager.rs: analisi e formattazione del valore multi file,
  sanificazione dei nomi, cancellazione dei file, limiti dimensionali,
  rifiuto dei nomi vuoti o non validi, rifiuto dei tentativi di
  attraversamento del percorso.
- config.rs: caricamento dei valori predefiniti, gestione del file
  corrotto, salvataggio e caricamento dei dati, lettura e scrittura dei
  singoli valori.
- state.rs: stato iniziale non autenticato e vuoto, mutabilità del flag
  di autenticazione.

### Eseguire tutti i test

```bash
npm run test:all
```

## Copertura

La copertura dei test è imposta da soglie definite nel file
vitest.config.ts.

| Metrica | Soglia | Attuale |
|---------|--------|---------|
| Statements | 100% | 100% (415 su 415) |
| Lines | 100% | 100% (374 su 374) |
| Functions | 99% | 100% (159 su 159) |
| Branches | 95% | 96,6% (231 su 239) |

Tutti i moduli di logica pura, ovvero validators, fileHelpers, api e
ToastContext, raggiungono il 100% su tutte le metriche misurate.

Tutti i componenti React raggiungono il 100% su tutte le metriche
misurate.

Tutti i dialoghi, ad eccezione di RecordFormDialog, raggiungono il 100%
su tutte le metriche misurate.

RecordFormDialog mantiene il 100% su statements, lines e functions, con
una copertura dell'86,6% sui branch. Alcuni rami residui sono fallback
difensivi dell'operatore di coalescenza nulla, necessari per soddisfare
il sistema di tipi TypeScript con l'opzione noUncheckedIndexedAccess
attiva, ma non vengono mai attivati a runtime poiché lo stato è sempre
inizializzato per tutte le colonne dati.

La shell di integrazione App.tsx è esclusa dalla soglia globale di
copertura perché alcuni percorsi di fallback richiederebbero un mock
completo del runtime Tauri non riproducibile in ambiente di test. È
comunque coperta da test di integrazione end to end che verificano
autenticazione, operazioni sui record, undo e redo, CSV, allegati,
ricerca e scorciatoie da tastiera.

Per generare il report HTML di copertura:

```bash
npm run test:coverage
```

Il report viene generato in coverage/index.html.

Per la copertura Rust con tarpaulin:

```bash
npm run test:rust:coverage
```

Il report viene generato in src-tauri/coverage.

## Struttura del progetto

```
DatabasePro/
  package.json                 Script npm e dipendenze frontend
  tsconfig.json                Configurazione TypeScript principale
  tsconfig.node.json           Configurazione TypeScript per vite.config.ts
  tsconfig.test.json           Configurazione TypeScript per i test
  vite.config.ts               Configurazione Vite per la build di produzione
  vitest.config.ts             Configurazione Vitest per test e copertura
  index.html                   Punto di ingresso HTML
  README.md                    Questo file
  CHANGELOG.md                 Registro delle modifiche

  src/                         Frontend React e TypeScript
    main.tsx                   Avvio dell'applicazione React
    App.tsx                    Shell di integrazione, stato globale
    App.css                    Stili della shell

    components/                Componenti di interfaccia
      LoginScreen.tsx          Schermata di autenticazione
      Sidebar.tsx               Barra laterale con elenco tabelle
      Topbar.tsx                Barra superiore con azioni e ricerca
      DataGrid.tsx               Griglia dati con rinomina colonne
      Modal.tsx                  Componente modale riutilizzabile
      ToastStack.tsx             Elenco di notifiche temporanee

    dialogs/                   Finestre di dialogo
      NewTableDialog.tsx        Creazione di una nuova tabella
      AddColumnDialog.tsx       Aggiunta di una colonna
      RecordFormDialog.tsx      Form di creazione e modifica record
      ChangePasswordDialog.tsx  Cambio password
      ConfirmDialog.tsx         Conferme per operazioni distruttive
      TutorialDialog.tsx        Guida introduttiva

    lib/                       Livello applicativo
      api.ts                    Wrapper delle chiamate invoke di Tauri
      types.ts                  Tipi condivisi, corrispondenti ai tipi Rust
      validators.ts              Validazione e sanitizzazione dell'input
      fileHelpers.ts             Analisi del formato multi file e download
      ToastContext.tsx           Contesto React per le notifiche

    styles/                    Fogli di stile globali
      global.css                 Variabili CSS, reset, barra di scorrimento
      components.css             Classi condivise per pulsanti, modali,
                                  badge

    test/                      Infrastruttura di test
      setup.ts                   Configurazione globale, mock di Tauri,
                                  pulizia del DOM tra i test

  src-tauri/                  Backend Rust
    Cargo.toml                 Dipendenze e profili di build Rust
    tauri.conf.json             Configurazione Tauri, finestra, bundle, CSP
    build.rs                    Script di build Tauri
    capabilities/
      default.json               Permessi della finestra principale
    icons/                      Icone dell'applicazione

    src/
      main.rs                    Punto di ingresso dell'eseguibile
      lib.rs                     Inizializzazione Tauri e registrazione
                                  dei comandi
      state.rs                   Stato globale condiviso
      config.rs                  Persistenza delle preferenze in formato
                                  JSON
      crypto.rs                  Cifratura AES 256 GCM
      auth.rs                    Autenticazione PBKDF2 HMAC SHA256 e
                                  policy password
      db.rs                      Gestione SQLite, operazioni sui record,
                                  undo e redo, CSV, escape LIKE
      file_manager.rs             Gestione degli allegati cifrati
      commands.rs                 Comandi Tauri esposti al frontend
```

## Qualità del codice

### TypeScript

- Modalità strict attiva, con noUnusedLocals, noUnusedParameters,
  noFallthroughCasesInSwitch, noImplicitReturns, noUncheckedIndexedAccess
  e forceConsistentCasingInFileNames.
- Target di compilazione ES2023 con libreria ES2023 e DOM.
- Alias di percorso per import puliti verso la cartella src.

### Rust

- Edition 2021, versione minima dichiarata 1.85.
- Profilo di release ottimizzato per dimensione del binario.
- Gestione degli errori con tipi dedicati tramite la libreria thiserror.
- Quoting sicuro degli identificatori SQLite con raddoppiamento delle
  virgolette.
- Confronto a tempo costante per le password tramite la libreria subtle.

### Sicurezza

- Cifratura AES 256 GCM autenticata per database e allegati.
- Derivazione della chiave con PBKDF2 HMAC SHA256 e 200000 iterazioni.
- File di chiavi e di autenticazione con permessi ristretti, modalità
  0600 su Unix e attributi nascosto e sistema su Windows.
- Scritture atomiche per i file di autenticazione.
- Sanitizzazione con escape HTML del testo immesso dall'utente.
- Escape dei caratteri jolly nella clausola LIKE durante la ricerca.
- Sanificazione dei nomi dei file allegati.
- Limite dimensionale per gli allegati, pari a 100 megabyte.
- Validazione rigorosa degli identificatori SQLite, con rifiuto dei
  caratteri di controllo.
- Validazione dei nomi dei file memorizzati prima della costruzione dei
  percorsi su disco per la lettura, l'apertura e la cancellazione degli
  allegati.

## Licenza

Progetto privato, tutti i diritti riservati. Il progetto non è ancora
stato distribuito pubblicamente.
