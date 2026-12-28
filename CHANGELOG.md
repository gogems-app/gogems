# Changelog

All notable public releases of **Gogems for macOS** and its official browser extensions are documented in this file.

Every official release ships with verified checksums (`SHA256SUMS.txt` and `EXTENSION_FILES_SHA256.txt`) on [GitHub Releases](https://github.com/gogems-app/gogems/releases).

## [Unreleased]

### Added
- Public open-audit repository containing the complete Chrome / Edge / Firefox extension source (`extensions/`), zero-dependency Rust Native Messaging bridge (`bridge/`), local IPC protocol specification (`audit/PROTOCOL.md`), outbound network manifest (`audit/NETWORK_MANIFEST.md`), automated privacy invariant checks, and reproducible extension verification scripts.
- Official Homebrew Cask tap (`gogems-app/homebrew-tap`).

## [1.0.0] - TBD (Upcoming Public Launch)

### Highlights
- **Local-First Multi-Browser Two-Way Sync**: Real-time bidirectional sync across 9 verified browsers on macOS (Chrome, Edge, Firefox, Brave, Opera, Tabbit, Quark, Ego Lite, Zen) plus read-only local Safari access.
- **Zero-Account, Zero-Telemetry Architecture**: Single local SQLite library, pre-merge raw HTML backups, batch-deletion protection, 30-day trash, and standard HTML import/export.
- **Global Search & Local Semantic Retrieval**: `⌥⌘G` floating launcher with instant FTS5 search and offline `bge-small-zh` semantic search + macOS 15+ native offline translation.
- **Smart Browser Routing & Incognito Opening**: Route by folder, bookmark, or Top Site; open one-off or default incognito/private windows; zero-reload switching to already-open tabs.
- **One-Time Buyout Pro & 14-Day No-Card Trial**: Free forever for 2 active browsers; Pro lifetime license (1 key for 3 Macs) with Ed25519 offline verification after a single day-14 check.
