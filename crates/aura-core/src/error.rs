//! Unified error type for aura-core.
use thiserror::Error;

#[derive(Debug, Error)]
pub enum AuraStageError {
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("HTTP error: {0}")]
    Http(String),
    #[error("D-Bus error: {0}")]
    DBus(String),
    #[error("{0}")]
    Other(String),
}

pub type Result<T> = std::result::Result<T, AuraStageError>;
