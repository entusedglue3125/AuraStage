# Contributing to AuraStage

Thank you for your interest in contributing to **AuraStage**! Contributions are welcome via [GitHub Issues](https://github.com/entusedglue3125/AuraStage/issues) and [Pull Requests](https://github.com/entusedglue3125/AuraStage/pulls).

## Development Workflow

1. Fork the repository and create a feature branch from `main`.
2. Make focused, well-scoped changes.
3. Run formatting, linting, static checks, and tests before opening a pull request.
4. Open a Pull Request describing what changed, why, and how it was verified.

## Coding Standards & Static Checks

- **Rust (`crates/`)**:
  - Format code with `cargo fmt`.
  - Address all compiler warnings and run `cargo clippy --workspace --all-targets`.
- **TypeScript / Web UI (`web/`)**:
  - Maintain strict TypeScript types (`npx tsc --noEmit` inside `web/`).

## Testing Policy

- Every new major feature or bug fix **must include automated tests** (or an update to existing tests) covering the new behavior or regression.
- Run the test suites before submitting a PR:
  - Rust workspace tests: `cargo test --workspace`
  - Web/UI tests: `node --test web/tests/*.test.mjs`

## Reporting Bugs & Security Issues

- For general bugs and feature requests, open an issue on [GitHub Issues](https://github.com/entusedglue3125/AuraStage/issues).
- For security vulnerabilities, please follow [SECURITY.md](SECURITY.md) and report privately.
