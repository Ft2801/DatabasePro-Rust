//! Gestione degli allegati: cifratura, decifratura in file temporanei,
//! e (de)serializzazione del formato multi-file salvato nelle colonne FILE.
//!
//! Formato di un singolo file nel DB: "nome_originale|nome_file_cifrato"
//! Formato multi-file: "orig1|enc1;;orig2|enc2;;..."
//!
//! I caratteri `|` e `;;` presenti nel nome originale vengono sostituiti
//! con un underscore durante la serializzazione, così da non rompere il
//! parsing successivo: il nome visualizzato è di conseguenza sempre sicuro.

use crate::crypto::EncryptionKey;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use thiserror::Error;
use uuid::Uuid;

const MAX_ATTACHMENT_BYTES: usize = 100 * 1024 * 1024; // 100 MB

#[derive(Debug, Error)]
pub enum FileManagerError {
    #[error("errore di I/O: {0}")]
    Io(#[from] std::io::Error),
    #[error("errore di crittografia: {0}")]
    Crypto(#[from] crate::crypto::CryptoError),
    #[error("file non trovato")]
    NotFound,
    #[error("allegato troppo grande: massimo {max} byte, ricevuti {got}")]
    TooLarge { max: usize, got: usize },
    #[error("nome file non valido")]
    InvalidName,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttachedFile {
    pub original_name: String,
    pub stored_name: String,
}

/// Verifica che `stored_name` sia un nome file "semplice" generato dal
/// sistema (nessun separatore di percorso, nessun componente `..`, nessun
/// path assoluto), prima di usarlo per costruire un percorso su disco.
///
/// `stored_name` viaggia dal frontend fino a questa funzione attraverso i
/// comandi Tauri (`read_attachment`, `open_attachment`, `delete_attachment`)
/// come stringa arbitraria: nell'uso normale dell'app è sempre un valore
/// generato da `store_file`/`store_bytes` (UUID + ".enc"), ma trattandolo
/// come fidato senza controlli si aprirebbe una via di path traversal verso
/// `files_dir.join(stored_name)`, capace di raggiungere file arbitrari sul
/// filesystem (ad es. `../../../etc/passwd` o un percorso assoluto).
fn is_safe_stored_name(name: &str) -> bool {
    if name.trim().is_empty() {
        return false;
    }
    // Un solo componente di percorso, niente radice/prefissi e niente `..`.
    let mut components = Path::new(name).components();
    let first_is_normal_and_whole = match components.next() {
        Some(std::path::Component::Normal(c)) => c.to_str() == Some(name),
        _ => false,
    };
    // Se ci sono altri componenti dopo il primo, il nome contiene un
    // separatore di percorso e non è un nome file semplice.
    first_is_normal_and_whole && components.next().is_none()
}

/// Restituisce la directory dove sono conservati i file allegati cifrati,
/// creandola se necessario.
#[allow(dead_code)]
pub fn files_dir(app_data_dir: &Path) -> std::io::Result<PathBuf> {
    let dir = app_data_dir.join("files");
    fs::create_dir_all(&dir)?;
    Ok(dir)
}

/// Cifra `source_path` e lo salva nella directory dei file allegati con un
/// nome generato casualmente. Restituisce il nome file originale e quello
/// memorizzato su disco.
#[allow(dead_code)]
pub fn store_file(
    key: &EncryptionKey,
    files_dir: &Path,
    source_path: &Path,
    original_name: &str,
) -> Result<AttachedFile, FileManagerError> {
    let metadata = fs::metadata(source_path)?;
    if metadata.len() as usize > MAX_ATTACHMENT_BYTES {
        return Err(FileManagerError::TooLarge {
            max: MAX_ATTACHMENT_BYTES,
            got: metadata.len() as usize,
        });
    }

    let stored_name = format!("{}.enc", Uuid::new_v4().simple());
    let dest_path = files_dir.join(&stored_name);
    key.encrypt_file(source_path, &dest_path)?;

    Ok(AttachedFile {
        original_name: sanitize_original_name(original_name),
        stored_name,
    })
}

/// Cifra dati binari già in memoria (ricevuti dal frontend) e li salva.
pub fn store_bytes(
    key: &EncryptionKey,
    files_dir: &Path,
    data: &[u8],
    original_name: &str,
) -> Result<AttachedFile, FileManagerError> {
    if data.len() > MAX_ATTACHMENT_BYTES {
        return Err(FileManagerError::TooLarge {
            max: MAX_ATTACHMENT_BYTES,
            got: data.len(),
        });
    }
    if original_name.trim().is_empty() {
        return Err(FileManagerError::InvalidName);
    }

    let stored_name = format!("{}.enc", Uuid::new_v4().simple());
    let dest_path = files_dir.join(&stored_name);
    let token = key.encrypt_bytes(data)?;
    fs::write(&dest_path, token)?;

    Ok(AttachedFile {
        original_name: sanitize_original_name(original_name),
        stored_name,
    })
}

/// Decifra un file allegato e restituisce i byte in chiaro.
pub fn read_decrypted(
    key: &EncryptionKey,
    files_dir: &Path,
    stored_name: &str,
) -> Result<Vec<u8>, FileManagerError> {
    if !is_safe_stored_name(stored_name) {
        return Err(FileManagerError::InvalidName);
    }
    let path = files_dir.join(stored_name);
    if !path.exists() {
        return Err(FileManagerError::NotFound);
    }
    Ok(key.decrypt_file(&path)?)
}

/// Decifra un file allegato in una posizione temporanea, utile per aprirlo
/// con l'applicazione di sistema predefinita. Restituisce il percorso del
/// file temporaneo creato.
pub fn decrypt_to_temp(
    key: &EncryptionKey,
    files_dir: &Path,
    stored_name: &str,
    original_name: &str,
) -> Result<PathBuf, FileManagerError> {
    let data = read_decrypted(key, files_dir, stored_name)?;
    let ext = Path::new(original_name)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");

    let mut temp_path = std::env::temp_dir();
    let temp_name = if ext.is_empty() {
        format!("dbpro_{}", Uuid::new_v4().simple())
    } else {
        format!("dbpro_{}.{}", Uuid::new_v4().simple(), ext)
    };
    temp_path.push(temp_name);

    fs::write(&temp_path, data)?;
    Ok(temp_path)
}

/// Elimina un file allegato cifrato dal disco. Non genera errore se il
/// file non esiste già.
pub fn delete_stored_file(files_dir: &Path, stored_name: &str) -> bool {
    if !is_safe_stored_name(stored_name) {
        return false;
    }
    let path = files_dir.join(stored_name);
    if path.exists() {
        fs::remove_file(path).is_ok()
    } else {
        false
    }
}

/// Analizza il valore grezzo di una colonna FILE nel formato multi-file.
pub fn parse_multi_file_value(raw: &str) -> Vec<AttachedFile> {
    if raw.trim().is_empty() {
        return Vec::new();
    }
    raw.split(";;")
        .filter(|part| !part.trim().is_empty())
        .filter_map(|part| parse_single(part.trim()))
        .collect()
}

fn parse_single(part: &str) -> Option<AttachedFile> {
    if let Some((orig, enc)) = part.split_once('|') {
        Some(AttachedFile {
            original_name: orig.to_string(),
            stored_name: enc.to_string(),
        })
    } else if !part.is_empty() {
        // Formato legacy senza separatore: usa lo stesso nome per entrambi.
        Some(AttachedFile {
            original_name: part.to_string(),
            stored_name: part.to_string(),
        })
    } else {
        None
    }
}

/// Serializza una lista di file nel formato multi-file da salvare nel DB.
#[allow(dead_code)]
pub fn format_multi_file_value(files: &[AttachedFile]) -> String {
    files
        .iter()
        .map(|f| format!("{}|{}", sanitize_original_name(&f.original_name), f.stored_name))
        .collect::<Vec<_>>()
        .join(";;")
}

/// Restituisce i nomi visualizzabili (separati da virgola) di un valore
/// multi-file, per la visualizzazione nella griglia.
#[allow(dead_code)]
pub fn display_names(raw: &str) -> String {
    parse_multi_file_value(raw)
        .into_iter()
        .map(|f| f.original_name)
        .collect::<Vec<_>>()
        .join(", ")
}

/// Sostituisce i caratteri che romperebbero il formato multi-file (`|` e
/// la sequenza `;;`) con un underscore, garantendo che il parsing successivo
/// sia sempre deterministico.
pub fn sanitize_original_name(name: &str) -> String {
    name.replace('|', "_").replace(";;", "_")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitize_replaces_pipe_and_separator() {
        assert_eq!(sanitize_original_name("file|name"), "file_name");
        assert_eq!(sanitize_original_name("a;;b"), "a_b");
        assert_eq!(sanitize_original_name("normal.pdf"), "normal.pdf");
    }

    #[test]
    fn parse_empty_returns_empty_vec() {
        assert!(parse_multi_file_value("").is_empty());
        assert!(parse_multi_file_value("   ").is_empty());
    }

    #[test]
    fn parse_single_file_value() {
        let v = parse_multi_file_value("report.pdf|abc.enc");
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].original_name, "report.pdf");
        assert_eq!(v[0].stored_name, "abc.enc");
    }

    #[test]
    fn parse_multi_file_value_serializes_roundtrip() {
        let files = vec![
            AttachedFile {
                original_name: "a.txt".into(),
                stored_name: "x.enc".into(),
            },
            AttachedFile {
                original_name: "b.txt".into(),
                stored_name: "y.enc".into(),
            },
        ];
        let raw = format_multi_file_value(&files);
        let parsed = parse_multi_file_value(&raw);
        assert_eq!(parsed.len(), 2);
        assert_eq!(parsed[0].original_name, "a.txt");
        assert_eq!(parsed[1].stored_name, "y.enc");
    }

    #[test]
    fn parse_legacy_format_without_separator() {
        let v = parse_multi_file_value("onlyname.enc");
        assert_eq!(v.len(), 1);
        assert_eq!(v[0].original_name, "onlyname.enc");
        assert_eq!(v[0].stored_name, "onlyname.enc");
    }

    #[test]
    fn display_names_joined_by_comma() {
        let raw = "a.txt|x.enc;;b.txt|y.enc";
        assert_eq!(display_names(raw), "a.txt, b.txt");
        assert_eq!(display_names(""), "");
    }

    #[test]
    fn delete_missing_file_returns_false() {
        let dir = std::env::temp_dir();
        assert!(!delete_stored_file(&dir, "definitely_missing.enc"));
        assert!(!delete_stored_file(&dir, ""));
    }

    #[test]
    fn read_decrypted_rejects_empty_name() {
        let key = EncryptionKey::generate();
        let dir = std::env::temp_dir();
        assert!(matches!(
            read_decrypted(&key, &dir, ""),
            Err(FileManagerError::InvalidName)
        ));
        assert!(matches!(
            read_decrypted(&key, &dir, "   "),
            Err(FileManagerError::InvalidName)
        ));
    }

    #[test]
    fn is_safe_stored_name_accepts_simple_names() {
        assert!(is_safe_stored_name("abc123.enc"));
        assert!(is_safe_stored_name("a"));
        assert!(is_safe_stored_name("file name with spaces.enc"));
    }

    #[test]
    fn is_safe_stored_name_rejects_path_traversal() {
        assert!(!is_safe_stored_name(""));
        assert!(!is_safe_stored_name("   "));
        assert!(!is_safe_stored_name(".."));
        assert!(!is_safe_stored_name("../secret.enc"));
        assert!(!is_safe_stored_name("../../etc/passwd"));
        assert!(!is_safe_stored_name("sub/dir/file.enc"));
        assert!(!is_safe_stored_name("."));
        assert!(!is_safe_stored_name("./file.enc"));
    }

    // Nota: il backslash (`\`) è un separatore di percorso solo su Windows.
    // Su Unix è un carattere valido all'interno di un nome file, quindi
    // "sub\dir\file.enc" è considerato un singolo nome file legittimo (anche
    // se insolito) su quella piattaforma, mentre su Windows verrebbe
    // correttamente scomposto in più componenti e respinto.
    #[cfg(windows)]
    #[test]
    fn is_safe_stored_name_rejects_backslash_separators_on_windows() {
        assert!(!is_safe_stored_name("sub\\dir\\file.enc"));
    }

    #[cfg(not(windows))]
    #[test]
    fn is_safe_stored_name_accepts_backslash_as_literal_char_on_unix() {
        assert!(is_safe_stored_name("sub\\dir\\file.enc"));
    }

    #[cfg(unix)]
    #[test]
    fn is_safe_stored_name_rejects_absolute_paths() {
        assert!(!is_safe_stored_name("/etc/passwd"));
        assert!(!is_safe_stored_name("/tmp/evil.enc"));
    }

    #[test]
    fn read_decrypted_rejects_path_traversal_attempt() {
        let key = EncryptionKey::generate();
        let dir = std::env::temp_dir();
        assert!(matches!(
            read_decrypted(&key, &dir, "../../../../etc/passwd"),
            Err(FileManagerError::InvalidName)
        ));
    }

    #[test]
    fn delete_stored_file_rejects_path_traversal_attempt() {
        let dir = std::env::temp_dir();
        // Un tentativo di attraversamento del percorso non deve mai
        // risultare in una cancellazione, indipendentemente dal fatto che
        // il file bersaglio esista o meno al di fuori di files_dir.
        assert!(!delete_stored_file(&dir, "../outside.enc"));
        assert!(!delete_stored_file(&dir, "sub/dir/../../escape.enc"));
    }

    #[test]
    fn decrypt_to_temp_rejects_path_traversal_attempt() {
        let key = EncryptionKey::generate();
        let dir = std::env::temp_dir();
        assert!(matches!(
            decrypt_to_temp(&key, &dir, "../../etc/passwd", "passwd"),
            Err(FileManagerError::InvalidName)
        ));
    }

    #[test]
    fn read_decrypted_missing_file_returns_not_found() {
        let key = EncryptionKey::generate();
        let dir = std::env::temp_dir();
        assert!(matches!(
            read_decrypted(&key, &dir, "nope.enc"),
            Err(FileManagerError::NotFound)
        ));
    }

    #[test]
    fn store_bytes_rejects_empty_name() {
        let key = EncryptionKey::generate();
        let dir = std::env::temp_dir();
        let result = store_bytes(&key, &dir, b"data", "  ");
        assert!(matches!(result, Err(FileManagerError::InvalidName)));
    }

    #[test]
    fn store_bytes_rejects_oversized_payload() {
        let key = EncryptionKey::generate();
        let dir = std::env::temp_dir();
        let big = vec![0u8; MAX_ATTACHMENT_BYTES + 1];
        let result = store_bytes(&key, &dir, &big, "big.bin");
        assert!(matches!(result, Err(FileManagerError::TooLarge { .. })));
    }

    #[test]
    fn store_bytes_roundtrip() {
        let key = EncryptionKey::generate();
        let dir = std::env::temp_dir();
        let attached = store_bytes(&key, &dir, b"hello", "notes.txt").unwrap();
        assert_eq!(attached.original_name, "notes.txt");
        assert!(attached.stored_name.ends_with(".enc"));

        let decrypted = read_decrypted(&key, &dir, &attached.stored_name).unwrap();
        assert_eq!(decrypted, b"hello");

        let removed = delete_stored_file(&dir, &attached.stored_name);
        assert!(removed);
    }

    #[test]
    fn sanitize_applied_in_format_and_roundtrip() {
        let files = vec![AttachedFile {
            original_name: "weird|name.txt".into(),
            stored_name: "abc.enc".into(),
        }];
        let raw = format_multi_file_value(&files);
        let parsed = parse_multi_file_value(&raw);
        assert_eq!(parsed.len(), 1);
        assert_eq!(parsed[0].original_name, "weird_name.txt");
    }
}
