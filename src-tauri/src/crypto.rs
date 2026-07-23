//! Modulo di crittografia simmetrica per database e file allegati.
//!
//! Usa AES-256-GCM (AEAD) al posto del Fernet (AES-128-CBC + HMAC) della
//! versione Python originale: stesso modello di sicurezza (crittografia
//! autenticata con chiave simmetrica generata casualmente e persistita su
//! disco), ma con un algoritmo moderno e nativamente supportato in Rust.
//!
//! Formato del token cifrato su disco:
//!   [12 byte nonce] [ciphertext || tag(16 byte)]

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use base64::Engine;
use rand::Rng;
use std::fs;
use std::path::Path;
use thiserror::Error;

const NONCE_LEN: usize = 12;
pub const KEY_LEN: usize = 32;

#[derive(Debug, Error)]
pub enum CryptoError {
    #[error("errore di I/O: {0}")]
    Io(#[from] std::io::Error),
    #[error("token cifrato non valido o corrotto")]
    InvalidToken,
    #[error("chiave di crittografia non valida")]
    InvalidKey,
    #[error("errore di crittografia")]
    EncryptionFailed,
}

/// Rappresenta una chiave simmetrica caricata in memoria, usata per
/// cifrare/decifrare sia il database che i file allegati.
#[derive(Clone)]
pub struct EncryptionKey {
    bytes: [u8; KEY_LEN],
}

impl EncryptionKey {
    /// Genera una nuova chiave casuale sicura.
    pub fn generate() -> Self {
        let mut bytes = [0u8; KEY_LEN];
        rand::rng().fill_bytes(&mut bytes);
        Self { bytes }
    }

    /// Carica una chiave esistente da file, oppure la genera e la salva
    /// se il file non esiste ancora. Il file viene scritto con permessi
    /// ristretti (0600 su Unix) e nascosto quando possibile.
    pub fn load_or_create(key_path: &Path) -> Result<Self, CryptoError> {
        if key_path.exists() {
            let data = fs::read(key_path)?;
            Self::from_bytes(&data)
        } else {
            let key = Self::generate();
            key.save(key_path)?;
            Ok(key)
        }
    }

    pub fn from_bytes(data: &[u8]) -> Result<Self, CryptoError> {
        if data.len() != KEY_LEN {
            return Err(CryptoError::InvalidKey);
        }
        let mut bytes = [0u8; KEY_LEN];
        bytes.copy_from_slice(data);
        Ok(Self { bytes })
    }

    pub fn save(&self, key_path: &Path) -> Result<(), CryptoError> {
        fs::write(key_path, self.bytes)?;
        restrict_permissions(key_path);
        hide_file(key_path);
        Ok(())
    }

    fn cipher(&self) -> Aes256Gcm {
        let key = Key::<Aes256Gcm>::from(self.bytes);
        Aes256Gcm::new(&key)
    }

    /// Cifra dati arbitrari in memoria, restituendo il token completo
    /// (nonce + ciphertext) pronto per essere scritto su disco.
    pub fn encrypt_bytes(&self, plaintext: &[u8]) -> Result<Vec<u8>, CryptoError> {
        let cipher = self.cipher();
        let mut nonce_bytes = [0u8; NONCE_LEN];
        rand::rng().fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::from(nonce_bytes);

        let ciphertext = cipher
            .encrypt(&nonce, plaintext)
            .map_err(|_| CryptoError::EncryptionFailed)?;

        let mut out = Vec::with_capacity(NONCE_LEN + ciphertext.len());
        out.extend_from_slice(&nonce_bytes);
        out.extend_from_slice(&ciphertext);
        Ok(out)
    }

    /// Decifra un token precedentemente prodotto da `encrypt_bytes`.
    pub fn decrypt_bytes(&self, token: &[u8]) -> Result<Vec<u8>, CryptoError> {
        if token.len() < NONCE_LEN {
            return Err(CryptoError::InvalidToken);
        }
        let (nonce_bytes, ciphertext) = token.split_at(NONCE_LEN);
        let nonce_arr: &[u8; NONCE_LEN] = nonce_bytes
            .try_into()
            .map_err(|_| CryptoError::InvalidToken)?;
        let nonce = Nonce::from(*nonce_arr);
        let cipher = self.cipher();

        cipher
            .decrypt(&nonce, ciphertext)
            .map_err(|_| CryptoError::InvalidToken)
    }

    /// Cifra il contenuto di `source_path` scrivendo il risultato in `dest_path`.
    pub fn encrypt_file(&self, source_path: &Path, dest_path: &Path) -> Result<(), CryptoError> {
        let data = fs::read(source_path)?;
        let token = self.encrypt_bytes(&data)?;
        fs::write(dest_path, token)?;
        restrict_permissions(dest_path);
        hide_file(dest_path);
        Ok(())
    }

    /// Decifra `source_path` restituendo i byte in chiaro.
    pub fn decrypt_file(&self, source_path: &Path) -> Result<Vec<u8>, CryptoError> {
        let data = fs::read(source_path)?;
        self.decrypt_bytes(&data)
    }
}

/// Restringe i permessi del file al solo proprietario (equivalente a chmod 600).
#[cfg(unix)]
fn restrict_permissions(path: &Path) {
    use std::os::unix::fs::PermissionsExt;
    if let Ok(metadata) = fs::metadata(path) {
        let mut perms = metadata.permissions();
        perms.set_mode(0o600);
        let _ = fs::set_permissions(path, perms);
    }
}

#[cfg(not(unix))]
fn restrict_permissions(_path: &Path) {}

/// Nasconde il file su Windows impostando gli attributi hidden + system.
#[cfg(windows)]
fn hide_file(path: &Path) {
    use std::process::Command;
    // SetFileAttributesW non è direttamente esposto in std; usiamo attrib
    // come fallback portabile senza dipendenze aggiuntive da winapi.
    let _ = Command::new("attrib")
        .args(["+h", "+s", &path.to_string_lossy()])
        .output();
}

#[cfg(not(windows))]
fn hide_file(_path: &Path) {}

/// Codifica byte in base64 standard (utile per esportare/importare chiavi).
pub fn to_base64(data: &[u8]) -> String {
    base64::engine::general_purpose::STANDARD.encode(data)
}

pub fn from_base64(data: &str) -> Result<Vec<u8>, CryptoError> {
    base64::engine::general_purpose::STANDARD
        .decode(data)
        .map_err(|_| CryptoError::InvalidToken)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypt_decrypt_roundtrip() {
        let key = EncryptionKey::generate();
        let data = b"contenuto di prova del database";
        let token = key.encrypt_bytes(data).unwrap();
        let decrypted = key.decrypt_bytes(&token).unwrap();
        assert_eq!(decrypted, data);
    }

    #[test]
    fn wrong_key_fails() {
        let key_a = EncryptionKey::generate();
        let key_b = EncryptionKey::generate();
        let token = key_a.encrypt_bytes(b"segreto").unwrap();
        assert!(key_b.decrypt_bytes(&token).is_err());
    }

    #[test]
    fn empty_input_roundtrips() {
        let key = EncryptionKey::generate();
        let token = key.encrypt_bytes(b"").unwrap();
        assert!(token.len() > NONCE_LEN);
        let decrypted = key.decrypt_bytes(&token).unwrap();
        assert!(decrypted.is_empty());
    }

    #[test]
    fn decrypt_short_token_returns_invalid_token() {
        let key = EncryptionKey::generate();
        let short = [0u8; NONCE_LEN - 1];
        assert!(matches!(
            key.decrypt_bytes(&short),
            Err(CryptoError::InvalidToken)
        ));
    }

    #[test]
    fn decrypt_corrupted_token_returns_invalid_token() {
        let key = EncryptionKey::generate();
        let mut token = key.encrypt_bytes(b"dati").unwrap();
        // Altera un byte del ciphertext per invalidare il tag di autenticazione.
        let last = token.len() - 1;
        token[last] ^= 0xFF;
        assert!(matches!(
            key.decrypt_bytes(&token),
            Err(CryptoError::InvalidToken)
        ));
    }

    #[test]
    fn from_bytes_rejects_wrong_length() {
        assert!(matches!(
            EncryptionKey::from_bytes(&[0u8; KEY_LEN - 1]),
            Err(CryptoError::InvalidKey)
        ));
        assert!(matches!(
            EncryptionKey::from_bytes(&[0u8; KEY_LEN + 1]),
            Err(CryptoError::InvalidKey)
        ));
        assert!(matches!(
            EncryptionKey::from_bytes(&[]),
            Err(CryptoError::InvalidKey)
        ));
    }

    #[test]
    fn from_bytes_accepts_correct_length() {
        let raw = [42u8; KEY_LEN];
        let key = EncryptionKey::from_bytes(&raw).unwrap();
        let data = b"x";
        let token = key.encrypt_bytes(data).unwrap();
        assert_eq!(key.decrypt_bytes(&token).unwrap(), data);
    }

    #[test]
    fn load_or_create_creates_new_key_file() {
        let dir = std::env::temp_dir().join(format!("ktest_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&dir).unwrap();
        let key_path = dir.join("key.bin");

        let key1 = EncryptionKey::load_or_create(&key_path).unwrap();
        assert!(key_path.exists());
        let key2 = EncryptionKey::load_or_create(&key_path).unwrap();

        // Lo stesso file produce chiavi funzionalmente identiche.
        let token = key1.encrypt_bytes(b"verifica").unwrap();
        assert_eq!(key2.decrypt_bytes(&token).unwrap(), b"verifica");

        let _ = std::fs::remove_file(&key_path);
        let _ = std::fs::remove_dir(&dir);
    }

    #[test]
    fn encrypt_decrypt_file_roundtrip() {
        let dir = std::env::temp_dir().join(format!("ftest_{}", uuid::Uuid::new_v4().simple()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("plain.txt");
        let enc = dir.join("plain.enc");
        std::fs::write(&src, b"contenuto segreto").unwrap();

        let key = EncryptionKey::generate();
        key.encrypt_file(&src, &enc).unwrap();
        assert!(enc.exists());

        let decrypted = key.decrypt_file(&enc).unwrap();
        assert_eq!(decrypted, b"contenuto segreto");

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn base64_roundtrip() {
        let data = b"abc 123 xyz";
        let encoded = to_base64(data);
        assert_eq!(from_base64(&encoded).unwrap(), data);
    }

    #[test]
    fn from_base64_rejects_invalid_input() {
        assert!(matches!(from_base64("!!!"), Err(CryptoError::InvalidToken)));
    }
}
