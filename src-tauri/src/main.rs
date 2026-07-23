// Previene l'apertura di una console aggiuntiva su Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    database_pro_lib::run();
}
