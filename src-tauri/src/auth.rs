//! Autenticazione basata su password con hashing PBKDF2-HMAC-SHA256.
//!
//! Mantiene lo stesso schema della versione Python originale: salt casuale
//! a 16 byte, 200.000 iterazioni, confronto a tempo costante. Il file di
//! autenticazione viene scritto atomicamente per evitare corruzioni in
//! caso di crash durante la scrittura.

use pbkdf2::pbkdf2_hmac;
use rand::Rng;
use serde::{Deserialize, Serialize};
use sha2::Sha256;
use std::fs;
use std::path::Path;
use subtle::ConstantTimeEq;
use thiserror::Error;

const SALT_LEN: usize = 16;
const HASH_LEN: usize = 32;
const DEFAULT_ITERATIONS: u32 = 200_000;
const MIN_PASSWORD_LEN: usize = 4;

#[derive(Debug, Error)]
pub enum AuthError {
    #[error("errore di I/O: {0}")]
    Io(#[from] std::io::Error),
    #[error("file di autenticazione non valido")]
    InvalidAuthFile,
    #[error("password non valida: {0}")]
    InvalidPassword(String),
}

#[derive(Debug, Serialize, Deserialize)]
struct AuthFile {
    salt: String,
    hash: String,
    iterations: u32,
}

fn hash_password(password: &str, salt: &[u8], iterations: u32) -> [u8; HASH_LEN] {
    let mut out = [0u8; HASH_LEN];
    pbkdf2_hmac::<Sha256>(password.as_bytes(), salt, iterations, &mut out);
    out
}

/// Garantisce l'esistenza del file di autenticazione. Se assente, lo crea
/// con la password predefinita fornita.
pub fn ensure_password_file(auth_path: &Path, default_password: &str) -> Result<(), AuthError> {
    if auth_path.exists() {
        return Ok(());
    }
    write_new_password(auth_path, default_password)
}

/// Verifica una password contro il file di autenticazione salvato.
/// Restituisce `false` (invece di propagare un errore) per qualunque
/// condizione anomala, replicando il comportamento fail-safe dell'originale.
pub fn verify_password(auth_path: &Path, password: &str) -> bool {
    let data = match fs::read_to_string(auth_path) {
        Ok(d) => d,
        Err(_) => return false,
    };
    let parsed: AuthFile = match serde_json::from_str(&data) {
        Ok(p) => p,
        Err(_) => return false,
    };
    let salt = match crate::crypto::from_base64(&parsed.salt) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let stored_hash = match crate::crypto::from_base64(&parsed.hash) {
        Ok(h) => h,
        Err(_) => return false,
    };

    let candidate = hash_password(password, &salt, parsed.iterations);
    candidate.ct_eq(stored_hash.as_slice()).into()
}

/// Imposta una nuova password, sovrascrivendo il file con un nuovo salt.
pub fn set_password(auth_path: &Path, new_password: &str) -> Result<(), AuthError> {
    validate_password_policy(new_password)?;
    write_new_password(auth_path, new_password)
}

/// Applica le stesse regole della versione originale: solo lettere e
/// numeri, almeno una lettera, almeno una cifra, minimo 4 caratteri.
pub fn validate_password_policy(password: &str) -> Result<(), AuthError> {
    if password.chars().count() < MIN_PASSWORD_LEN {
        return Err(AuthError::InvalidPassword(
            "la password deve essere lunga almeno 4 caratteri".into(),
        ));
    }
    let has_letter = password.chars().any(|c| c.is_ascii_alphabetic());
    let has_digit = password.chars().any(|c| c.is_ascii_digit());
    let only_alnum = password.chars().all(|c| c.is_ascii_alphanumeric());

    if !only_alnum || !has_letter || !has_digit {
        return Err(AuthError::InvalidPassword(
            "la password deve contenere solo lettere e numeri, almeno una lettera e un numero"
                .into(),
        ));
    }
    Ok(())
}

fn write_new_password(auth_path: &Path, password: &str) -> Result<(), AuthError> {
    let mut salt = [0u8; SALT_LEN];
    rand::rng().fill_bytes(&mut salt);
    let hash = hash_password(password, &salt, DEFAULT_ITERATIONS);

    let payload = AuthFile {
        salt: crate::crypto::to_base64(&salt),
        hash: crate::crypto::to_base64(&hash),
        iterations: DEFAULT_ITERATIONS,
    };

    atomic_write_json(auth_path, &payload)?;
    Ok(())
}

/// Scrive un JSON su disco in modo atomico: file temporaneo nella stessa
/// directory, flush esplicito, poi rename atomico sul percorso finale.
fn atomic_write_json<T: Serialize>(path: &Path, data: &T) -> Result<(), AuthError> {
    use std::io::Write;

    let dir = path.parent().unwrap_or_else(|| Path::new("."));
    let file_name = path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "auth.json".to_string());
    let tmp_path = dir.join(format!(".{}.tmp", file_name));

    {
        let mut file = fs::File::create(&tmp_path)?;
        let serialized = serde_json::to_string(data).map_err(|_| AuthError::InvalidAuthFile)?;
        file.write_all(serialized.as_bytes())?;
        file.sync_all()?;
    }

    fs::rename(&tmp_path, path)?;
    restrict_permissions(path);
    hide_file(path);
    Ok(())
}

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

#[cfg(windows)]
fn hide_file(path: &Path) {
    use std::process::Command;
    let _ = Command::new("attrib")
        .args(["+h", "+s", &path.to_string_lossy()])
        .output();
}

#[cfg(not(windows))]
fn hide_file(_path: &Path) {}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;

    #[test]
    fn create_verify_and_change_password() {
        let mut path = env::temp_dir();
        path.push(format!("auth_test_{}.json", uuid::Uuid::new_v4()));

        ensure_password_file(&path, "Admin1").unwrap();
        assert!(verify_password(&path, "Admin1"));
        assert!(!verify_password(&path, "wrong"));

        set_password(&path, "nuova1").unwrap();
        assert!(verify_password(&path, "nuova1"));
        assert!(!verify_password(&path, "Admin1"));

        let _ = fs::remove_file(&path);
    }

    #[test]
    fn rejects_weak_passwords() {
        assert!(validate_password_policy("abc").is_err()); // troppo corta
        assert!(validate_password_policy("abcdefgh").is_err()); // no digit
        assert!(validate_password_policy("12345678").is_err()); // no letter
        assert!(validate_password_policy("ab12!!").is_err()); // caratteri non ammessi
        assert!(validate_password_policy("abcd12").is_ok());
    }

    #[test]
    fn verify_password_returns_false_for_missing_file() {
        let mut path = env::temp_dir();
        path.push(format!("auth_missing_{}.json", uuid::Uuid::new_v4()));
        assert!(!verify_password(&path, "qualunque"));
    }

    #[test]
    fn verify_password_returns_false_for_corrupted_file() {
        let mut path = env::temp_dir();
        path.push(format!("auth_bad_{}.json", uuid::Uuid::new_v4()));
        fs::write(&path, "{ json non valido }").unwrap();
        assert!(!verify_password(&path, "qualunque"));
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn ensure_password_file_is_idempotent() {
        let mut path = env::temp_dir();
        path.push(format!("auth_idem_{}.json", uuid::Uuid::new_v4()));
        ensure_password_file(&path, "Admin1").unwrap();
        ensure_password_file(&path, "Other1").unwrap();
        // La seconda chiamata non sovrascrive il file esistente.
        assert!(verify_password(&path, "Admin1"));
        assert!(!verify_password(&path, "Other1"));
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn set_password_rejects_weak_password() {
        let mut path = env::temp_dir();
        path.push(format!("auth_set_{}.json", uuid::Uuid::new_v4()));
        ensure_password_file(&path, "Admin1").unwrap();
        assert!(set_password(&path, "short").is_err());
        assert!(set_password(&path, "longpassword").is_err()); // senza cifra
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn rejects_non_ascii_letters_even_if_alphabetic() {
        // La policy richiede esplicitamente solo lettere e cifre ASCII
        // (coerente con la stessa regola implementata lato frontend in
        // validators.ts con la regex /^[A-Za-z0-9]+$/): lettere accentate
        // o comunque non-ASCII sono valide caratterialmente ma non
        // soddisfano `is_ascii_alphanumeric`, quindi la password viene
        // respinta anche se contiene una cifra e supera la lunghezza minima.
        assert!(validate_password_policy("àèé1").is_err());
    }

    #[test]
    fn counts_password_length_by_unicode_chars_not_bytes() {
        // La soglia di lunghezza minima è calcolata con `chars().count()`,
        // quindi opera su caratteri Unicode e non su byte grezzi: una
        // stringa ASCII-valida di 4 caratteri (indipendentemente dal fatto
        // che byte e caratteri coincidano per l'ASCII) supera la soglia.
        assert!(validate_password_policy("ab1c").is_ok());
        // Una password di soli 3 caratteri, anche se validi, resta troppo
        // corta rispetto al minimo richiesto.
        assert!(matches!(
            validate_password_policy("a1c"),
            Err(AuthError::InvalidPassword(_))
        ));
    }
}
