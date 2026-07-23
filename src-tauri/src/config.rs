//! Persistenza delle preferenze applicative (tema selezionato, stato
//! visivo delle colonne per tabella) su un file JSON locale.

use serde_json::{Map, Value};
use std::fs;
use std::path::Path;

pub fn load(config_path: &Path) -> Map<String, Value> {
    if let Ok(content) = fs::read_to_string(config_path) {
        if let Ok(Value::Object(map)) = serde_json::from_str(&content) {
            return map;
        }
    }
    let mut default = Map::new();
    default.insert("theme".to_string(), Value::String("Elegant Dark".to_string()));
    default
}

pub fn save(config_path: &Path, data: &Map<String, Value>) -> std::io::Result<()> {
    let serialized = serde_json::to_string_pretty(data)?;
    fs::write(config_path, serialized)
}

pub fn get(data: &Map<String, Value>, key: &str) -> Option<Value> {
    data.get(key).cloned()
}

pub fn set(config_path: &Path, data: &mut Map<String, Value>, key: &str, value: Value) -> std::io::Result<()> {
    data.insert(key.to_string(), value);
    save(config_path, data)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::env;
    use std::fs;

    fn temp_config_path() -> std::path::PathBuf {
        let mut p = env::temp_dir();
        p.push(format!("dbpro_config_{}.json", uuid::Uuid::new_v4().simple()));
        p
    }

    #[test]
    fn load_returns_default_when_missing() {
        let path = temp_config_path();
        let data = load(&path);
        assert_eq!(data.get("theme").and_then(|v| v.as_str()), Some("Elegant Dark"));
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn load_returns_default_when_corrupted() {
        let path = temp_config_path();
        fs::write(&path, "{ not json }").unwrap();
        let data = load(&path);
        assert!(data.contains_key("theme"));
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn save_and_reload_roundtrip() {
        let path = temp_config_path();
        let mut data = Map::new();
        data.insert("theme".into(), Value::String("Light".into()));
        data.insert("count".into(), Value::Number(42.into()));
        save(&path, &data).unwrap();

        let reloaded = load(&path);
        assert_eq!(reloaded.get("theme").and_then(|v| v.as_str()), Some("Light"));
        assert_eq!(reloaded.get("count").and_then(|v| v.as_i64()), Some(42));
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn get_returns_some_for_existing_key() {
        let mut data = Map::new();
        data.insert("k".into(), Value::String("v".into()));
        assert_eq!(get(&data, "k").and_then(|v| v.as_str()), Some("v"));
    }

    #[test]
    fn get_returns_none_for_missing_key() {
        let data = Map::new();
        assert!(get(&data, "absent").is_none());
    }

    #[test]
    fn set_inserts_and_persists() {
        let path = temp_config_path();
        let mut data = Map::new();
        set(&path, &mut data, "theme", Value::String("Dark".into())).unwrap();
        assert_eq!(data.get("theme").and_then(|v| v.as_str()), Some("Dark"));
        let reloaded = load(&path);
        assert_eq!(reloaded.get("theme").and_then(|v| v.as_str()), Some("Dark"));
        let _ = fs::remove_file(&path);
    }

    #[test]
    fn set_overwrites_existing_value() {
        let path = temp_config_path();
        let mut data = Map::new();
        set(&path, &mut data, "k", Value::String("a".into())).unwrap();
        set(&path, &mut data, "k", Value::String("b".into())).unwrap();
        let reloaded = load(&path);
        assert_eq!(reloaded.get("k").and_then(|v| v.as_str()), Some("b"));
        let _ = fs::remove_file(&path);
    }
}
