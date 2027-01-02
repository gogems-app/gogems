<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

<h1 align="center">Gogems</h1>

<p align="center">
  <strong>Local-first, real-time multi-browser bookmark sync &amp; unified library for macOS.</strong><br/>
  Zero accounts. Zero cloud relay. Zero telemetry. Open-audit extensions &amp; native bridge.
</p>

<p align="center">
  <a href="https://github.com/gogems-app/gogems/actions/workflows/audit-ci.yml">
    <img src="https://github.com/gogems-app/gogems/actions/workflows/audit-ci.yml/badge.svg" alt="Privacy &amp; Build Audit CI" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-Apache--2.0-blue.svg" alt="License: Apache-2.0" />
  </a>
  <a href="https://gogems.app">
    <img src="https://img.shields.io/badge/macOS-15.0%2B%20Universal-111827.svg" alt="macOS 15.0+ Universal" />
  </a>
  <a href="./audit/PRIVACY_AUDIT.md">
    <img src="https://img.shields.io/badge/Telemetry-Zero-10b981.svg" alt="Zero Telemetry" />
  </a>
</p>

<p align="center">
  <a href="https://gogems.app">Website</a> ·
  <a href="https://github.com/gogems-app/gogems/releases">Releases &amp; Checksums</a> ·
  <a href="./audit/PRIVACY_AUDIT.md">Don't Trust, Verify (Audit Guide)</a> ·
  <a href="./docs/BROWSER_COMPATIBILITY.md">Browser Matrix</a> ·
  <a href="https://gogems.app/privacy">Privacy Policy</a>
</p>

---

## Why This Repository Exists

Bookmark managers ask for sensitive permissions—such as browser bookmark access, optional open-tab switching (`tabs`), and macOS Full Disk Access for Safari. **You shouldn't have to take "zero telemetry" on faith.**

Gogems follows a **closed-source native desktop core + open-audit browser boundary** model:

| Component | Source Status | What You Can Verify Here |
|---|---|---|
| **Browser Extensions** (`extensions/`) | **Open Source (Apache-2.0)** | Every line running inside Chrome, Edge, Firefox, Brave, Opera, Zen, etc.—reproducibly buildable to verify against official store packages. |
| **Firefox / Zen Native Bridge** (`bridge/`) | **Open Source (Apache-2.0)** | 169-line (156 non-empty), zero-dependency Rust source bridging Firefox/Zen `stdin/stdout` to local `0600` Unix domain sockets. |
| **Local IPC Protocol & Network Manifest** (`audit/`) | **Public Specification** | Complete WebSocket / Native Messaging message schema, all 5 outbound network request types, and step-by-step macOS runtime verification commands. |
| **macOS Desktop App** (`Gogems.app`) | **Proprietary (Signed & Notarized)** | Native Rust + SwiftUI engine; verifiable via Apple Developer ID notarization, `lsof`, Little Snitch / `nettop`, and published `SHA256SUMS.txt`. |

> **Zero-trust verification**: Follow [`audit/PRIVACY_AUDIT.md`](./audit/PRIVACY_AUDIT.md) to verify in 60 seconds that Gogems listens strictly on `127.0.0.1`, sends zero analytics, keeps tab matching inside browser memory, and matches the official store extension bundles file-for-file.

---

## What Gogems Does

- **One Local Library Across All Your Browsers**: Real-time bidirectional sync across **9 verified macOS browsers** (Chrome, Edge, Firefox, Brave, Opera, Tabbit, Quark, Ego Lite, Zen) + **read-only local Safari access** (zero conflict with iCloud).
- **Instant Global Launcher (`⌥⌘G`)**: Sub-50ms local FTS5 keyword search + built-in offline semantic search (`bge-small-zh` int8 ONNX) with macOS 15+ native offline cross-language translation.
- **Smart Browser Routing & Incognito Control**: Route by folder, individual bookmark, or Top Site; open one-off (`⇧↩`) or default incognito/private windows; switch to already-open tabs with zero reload.
- **Uncompromising Data Safety**: Untouched pre-merge HTML backups per browser, batch-deletion guard, 30-day trash, daily automatic snapshots, and standard HTML export anytime (zero lock-in).
- **Fair Pricing, Anti-Subscription**: **Free forever** for 2 active browsers (with full data-safety baseline). **14-day no-card Pro trial**, then **Early-bird \$19 one-time** (limited to first 300 seats, then \$29 · 3 Macs). Initial activation fetches your local offline credential; afterward Gogems only performs occasional silent license-status checks when online (never uploading bookmarks or usage data) and continues working normally completely offline.

---

## Download & Install

> Requires **macOS 15.0 Sequoia or later** (Apple Silicon & Intel Universal binary, Apple Developer ID signed & notarized).

### Option 1: Homebrew Cask (Recommended for Developers)

```bash
brew tap gogems-app/tap
brew install --cask gogems
```

### Option 2: Direct Download / GitHub Releases

- **Direct Universal DMG (v1.0.0 build 21 · Cloudflare R2 CDN)**: [Gogems-1.0.0-universal.dmg](https://dl.gogems.app/releases/1.0.0/21/Gogems-1.0.0-universal.dmg)
- **Official Website**: [https://gogems.app](https://gogems.app)
- **GitHub Releases (DMG + 6 Store Extension ZIPs + `SHA256SUMS.txt` + `EXTENSION_FILES_SHA256.txt`)**: [Releases](https://github.com/gogems-app/gogems/releases)

Verify your downloaded DMG against the published `SHA256SUMS.txt`:

```bash
shasum -a 256 -c SHA256SUMS.txt --ignore-missing
spctl -a -vv /Applications/Gogems.app
```

### Official Browser Extensions

> Chrome Web Store (2) and Microsoft Edge Add-ons (2) are **live**; Firefox AMO (2) is currently **in review**.

| Store | Status | Gogems Bookmark Sync (Main) | Gogems New Tab (Optional) |
|---|---|---|---|
| **Chrome Web Store** *(Chrome, Brave, Opera, Tabbit, Quark, Ego Lite)* | **Live** | [Install from Chrome Web Store](https://chromewebstore.google.com/detail/gogems-bookmark-sync/madjgeajejfbdbdmdpggildckhabbfka) (`madjgeajejfbdbdmdpggildckhabbfka`) | [Install New Tab](https://chromewebstore.google.com/detail/gogems-new-tab/djhpnofbafbgekkpnjpglodmdlhhchjn) (`djhpnofbafbgekkpnjpglodmdlhhchjn`) |
| **Microsoft Edge Add-ons** *(Edge)* | **Live** | [Install from Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/fikkgapeonliilgldedkfhgnldaagkmg) (`fikkgapeonliilgldedkfhgnldaagkmg`) | [Install New Tab](https://microsoftedge.microsoft.com/addons/detail/ogcmffekhgdfpfnlpljmodlemhcigpjf) (`ogcmffekhgdfpfnlpljmodlemhcigpjf`) |
| **Firefox AMO** *(Firefox, Zen)* | In Review | [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/gogems-bookmark-sync/) (`gogems-main@gogems.app`) | [New Tab](https://addons.mozilla.org/firefox/addon/gogems-new-tab/) (`gogems-newtab@gogems.app`) |

---

## Supported Browsers (Verified Matrix)

| Tier | Browsers | Sync Mode | Incognito Opening |
|---|---|---|---|
| **Real-Time Two-Way Sync** | Chrome, Edge, Firefox, Brave, Opera*, Tabbit, Quark, Ego Lite, Zen* | Local WebSocket (`127.0.0.1`) or Native Messaging (`0600` Unix socket) | Supported (Extension API + Native CLI) |
| **Local Read-Only** | Safari | Reads `~/Library/Safari/Bookmarks.plist` read-only (never modifies file) | N/A (Safari lacks external private-window API) |
| **HTML Import / Export** | Vivaldi, Dia, Perplexity Comet, ChatGPT Atlas, Doubao & others | Standard HTML bookmark import/export until full isolated verification | — |

*\*Opera syncs standard bookmark roots and excludes proprietary Speed Dials/Pinboards (does not allow New Tab override). Zen syncs standard Firefox Places bookmarks without touching Pinned Tabs/Essentials. See [`docs/BROWSER_COMPATIBILITY.md`](./docs/BROWSER_COMPATIBILITY.md) for details.*

---

## Audit & Build From Source

### 1. Run Automated Privacy Invariants & Extension Tests

```bash
cd extensions
npm ci
npm run typecheck
npm run test:delivery
npm run test:trees
npm run test:match
npm run package:stores
cd ..
node audit/check-privacy-invariants.mjs
```

### 2. Verify Store / Release Extension Bundles Against Source

Compare your locally built `extensions/release/*.zip` against the official `EXTENSION_FILES_SHA256.txt` published with each GitHub Release:

```bash
node audit/verify-extension.mjs --verify path/to/EXTENSION_FILES_SHA256.txt
```

### 3. Build the 169-Line Firefox / Zen Native Messaging Bridge

```bash
cd bridge
cargo build --release
```

Zero external crates—inspect all 169 lines (156 non-empty lines) in 2 minutes: [`bridge/src/main.rs`](./bridge/src/main.rs).

---

## Feedback, Browser Requests & Support

- **Bug reports & feature ideas**: [Open an Issue](https://github.com/gogems-app/gogems/issues/new/choose)
- **Request support for a new browser**: [Browser Compatibility Request](https://github.com/gogems-app/gogems/issues/new?template=browser_request.yml)
- **Privacy / security questions**: [`audit/PRIVACY_AUDIT.md`](./audit/PRIVACY_AUDIT.md) or email [support@gogems.app](mailto:support@gogems.app)
- **License & Device Portal**: [https://license.gogems.app/portal](https://license.gogems.app/portal)

---

## License

- Open-source audit components in this repository (`extensions/`, `bridge/`, `audit/`, `docs/`) are licensed under the **Apache License 2.0** ([`LICENSE`](./LICENSE)).
- The **Gogems** name, gem logo, and official extension identities are reserved trademarks ([`TRADEMARK.md`](./TRADEMARK.md)).
- The compiled macOS desktop application `Gogems.app` is proprietary software ([Terms of Service](https://gogems.app/terms)).
