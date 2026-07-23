import { Modal } from "../components/Modal";

interface TutorialSection {
  title: string;
  items: string[];
}

const SECTIONS: TutorialSection[] = [
  {
    title: "Gestione tabelle",
    items: [
      "Nella barra laterale sinistra trovi tutte le tabelle del database",
      "Clicca su una tabella per visualizzarne i dati",
      "Usa l'icona con il simbolo + per creare una nuova tabella",
      "Passa il mouse su una tabella e clicca l'icona cestino per eliminarla",
    ],
  },
  {
    title: "Visualizzazione dati",
    items: [
      "Una volta selezionata una tabella, i dati vengono mostrati nella griglia centrale",
      "La colonna ID è gestita internamente e non è modificabile",
      "Usa il campo di ricerca in alto per filtrare i record in tempo reale",
    ],
  },
  {
    title: "Gestione record",
    items: [
      "Nuovo record: apre il modulo per aggiungere una riga alla tabella",
      "L'icona matita su una riga apre il modulo di modifica",
      "L'icona cestino su una riga elimina il record, con conferma",
    ],
  },
  {
    title: "Gestione colonne",
    items: [
      "Il pulsante Colonna aggiunge un nuovo campo alla tabella corrente",
      "Tipi disponibili: Testo, Data, File allegato",
      "Le colonne di tipo File permettono di allegare più file per record",
    ],
  },
  {
    title: "Annulla e ripristina",
    items: [
      "L'applicazione tiene traccia delle ultime 3 operazioni",
      "Supporta l'annullamento di inserimenti, modifiche ed eliminazioni",
      "Le icone freccia nella barra superiore annullano o ripristinano l'ultima azione",
      "Scorciatoia da tastiera: Ctrl+Z per annullare, Ctrl+Shift+Z per ripristinare",
    ],
  },
  {
    title: "Sicurezza",
    items: [
      "Il database è protetto con crittografia AES-256-GCM a riposo",
      "L'icona lucchetto cambia la password di accesso all'applicazione",
      "L'icona di backup crea una copia di sicurezza cifrata del database",
    ],
  },
  {
    title: "Importa ed esporta",
    items: [
      "Esporta CSV salva la tabella corrente in un file CSV",
      "Importa CSV aggiunge record da un file CSV con intestazioni compatibili",
    ],
  },
];

interface TutorialDialogProps {
  onClose: () => void;
}

export function TutorialDialog({ onClose }: TutorialDialogProps) {
  return (
    <Modal
      title="Guida all'applicazione"
      onClose={onClose}
      width={520}
      footer={
        <button type="button" className="btn-primary" onClick={onClose}>
          Chiudi
        </button>
      }
    >
      <div className="tutorial-content">
        {SECTIONS.map((section) => (
          <div className="tutorial-section" key={section.title}>
            <h3>{section.title}</h3>
            <ul>
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}
