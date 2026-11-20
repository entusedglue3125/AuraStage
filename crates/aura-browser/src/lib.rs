//! aura-browser: Native Messaging host for Chrome/Firefox WebExtensions.
//!
//! The browser extension (adapted from AuraStageSafari) sends media state over
//! Chrome Native Messaging protocol (4-byte LE length prefix + JSON).
//! This crate listens on stdin for those messages and broadcasts to the
//! NowPlaying state channel.

pub mod host;
pub use host::NativeMessagingHost;
