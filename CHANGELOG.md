# Changelog

All notable public releases of **Gogems for macOS** and its official browser extensions are documented in this file.

Every official release ships with verified checksums (`SHA256SUMS.txt` and `EXTENSION_FILES_SHA256.txt`) on [GitHub Releases](https://github.com/gogems-app/gogems/releases).

## [1.0.0] - 2027-01-01 (Build 16)

### Highlights
- **Initial Public Release (macOS 15.0+ Universal)**: Signed with Apple Developer ID (`6JQ9KNYCU3`) and notarized by Apple (`Gogems-1.0.0-universal.dmg`), available via [gogems.app](https://gogems.app), [GitHub Releases](https://github.com/gogems-app/gogems/releases/tag/v1.0.0), and Homebrew Cask (`gogems-app/homebrew-tap`).
- **Local-First Multi-Browser Two-Way Sync**: Real-time bidirectional sync across 9 verified browsers on macOS (Chrome, Edge, Firefox, Brave, Opera, Tabbit, Quark, Ego Lite, Zen) plus read-only local Safari access.
- **Zero-Account, Zero-Telemetry Architecture**: Single local SQLite library, pre-merge raw HTML backups, batch-deletion protection, 30-day trash, daily/manual snapshots, and standard HTML import/export.
- **Global Search & Local Semantic Retrieval**: `⌥⌘G` floating launcher with instant FTS5 search, offline `bge-small-zh` semantic search, and macOS 15+ native offline cross-language translation.
- **Smart Browser Routing & Incognito Opening**: Route by folder, bookmark, or Top Site; open one-off (`⇧↩`) or 4-level default incognito/private windows; zero-reload switching to already-open tabs.
- **Open-Audit Extensions (`v1.0.0.16`) & Zero-Dep Bridge**: Chrome Web Store (2) and Microsoft Edge Add-ons (2) live; Firefox AMO (2) awaiting review; full reproducible source, `SHA256SUMS.txt`, and `EXTENSION_FILES_SHA256.txt` published on GitHub.
- **One-Time Buyout Pro & 14-Day No-Card Trial**: Free forever for 2 active browsers; Pro lifetime license (1 key for 3 Macs) with Ed25519 offline verification after a single day-14 check.
