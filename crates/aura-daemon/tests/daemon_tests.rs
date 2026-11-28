use sha2::{Digest, Sha256};
use std::io::Write;
use tempfile::NamedTempFile;

#[test]
fn test_sha256_file_hashing() {
    let mut file = NamedTempFile::new().expect("create temp file");
    write!(file, "hello aurastage linux port").expect("write to temp file");

    let bytes = std::fs::read(file.path()).expect("read temp file");
    let mut hasher = Sha256::new();
    hasher.update(&bytes);
    let hash = format!("{:x}", hasher.finalize());

    assert_eq!(hash.len(), 64);
    assert_eq!(
        hash,
        "b1058e404953a42dc3e1e64a4948127fea90a781f129bf639e24b2e8bf60f5bf"
    );
}

#[test]
fn test_ipc_request_serialization() {
    let req = serde_json::json!({
        "action": "player_action",
        "payload": "play_pause"
    });
    let s = serde_json::to_string(&req).expect("serialize");
    assert!(s.contains("player_action"));
}

#[test]
fn test_ipc_response_serialization() {
    let resp = serde_json::json!({
        "status": "ok",
        "data": {
            "title": "Golden Hour",
            "artist": "Nova Lane"
        }
    });
    let s = serde_json::to_string(&resp).expect("serialize");
    assert!(s.contains("Golden Hour"));
}
