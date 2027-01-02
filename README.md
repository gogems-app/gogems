<a id="readme-top"></a>

<p align="center">
  <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
</p>

<p align="center">
  <a href="https://gogems.app">
    <img src="./docs/assets/logo.png" alt="Gogems App Icon" width="88" height="88" />
  </a>
</p>

<h1 align="center">Gogems</h1>

<p align="center">
  <strong>Local-first, real-time multi-browser bookmark sync &amp; unified library for macOS.</strong><br/>
  Zero accounts · Zero cloud relay · Zero telemetry · Open-audit extensions &amp; native bridge
</p>

<p align="center">
  <a href="https://github.com/gogems-app/gogems/actions/workflows/audit-ci.yml">
    <img src="https://github.com/gogems-app/gogems/actions/workflows/audit-ci.yml/badge.svg" alt="Privacy &amp; Build Audit CI" />
  </a>
  <a href="https://github.com/gogems-app/gogems/releases/latest">
    <img src="https://img.shields.io/github/v/release/gogems-app/gogems?color=5856D6&amp;label=Release" alt="Latest Release" />
  </a>
  <a href="https://gogems.app">
    <img src="https://img.shields.io/badge/macOS-15.0%2B%20Universal-111827?logo=apple&amp;logoColor=white" alt="macOS 15.0+ Universal" />
  </a>
  <a href="./audit/PRIVACY_AUDIT.md">
    <img src="https://img.shields.io/badge/Telemetry-Zero-10b981" alt="Zero Telemetry" />
  </a>
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/License-Apache--2.0-2563eb" alt="License: Apache-2.0" />
  </a>
</p>

<p align="center">
  <a href="https://gogems.app"><strong>Website</strong></a> ·
  <a href="https://dl.gogems.app/releases/1.0.0/21/Gogems-1.0.0-universal.dmg"><strong>Download DMG</strong></a> ·
  <a href="https://github.com/gogems-app/gogems/releases">Releases &amp; Checksums</a> ·
  <a href="./audit/PRIVACY_AUDIT.md">60s Privacy Audit</a> ·
  <a href="./docs/BROWSER_COMPATIBILITY.md">Browser Matrix</a> ·
  <a href="https://gogems.app/privacy">Privacy Policy</a>
</p>

<p align="center">
  <a href="https://gogems.app">
    <img src="./docs/assets/hero-en.webp" alt="Gogems — Multiple browsers, one library" width="100%" />
  </a>
  <br/>
  <sub>Watch the interactive demo on <a href="https://gogems.app">gogems.app</a> · Signed &amp; notarized for macOS 15.0+ (Apple Silicon &amp; Intel)</sub>
</p>

---

## Feature Showcase

### Real-Time Multi-Browser Sync Hub

Keep **one single local bookmark library** across all your browsers on macOS. Any bookmark added, renamed, or moved syncs across **9 verified browsers** in real time, while **Safari** joins via read-only local access with zero iCloud conflicts.

<p align="center">
  <img src="./docs/assets/shot-topology-en.webp" alt="Gogems Browsers topology view showing real-time sync across Chrome, Edge, Firefox, Brave, and read-only Safari" width="92%" />
</p>

### Built for Multi-Browser Workflows

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-ext-save-en.webp" alt="Gogems browser extension popup suggesting folders and showing Top Sites" width="100%" />
      <br/><br/>
      <strong>Smart Extension &amp; Folder Suggestions</strong><br/>
      <sub>Save pages with contextual folder suggestions, cross-browser Top Sites, open-tab green indicators, and <code>⇧+Click</code> incognito opening.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-routing-en.webp" alt="Per-folder and per-bookmark smart browser routing in Gogems" width="100%" />
      <br/><br/>
      <strong>Smart Browser Routing</strong><br/>
      <sub>Assign default browsers per folder, individual bookmark, or Top Site—subfolders inherit automatically without affecting clicks inside browsers.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-incognito-en.webp" alt="Native incognito and private window control in Gogems" width="100%" />
      <br/><br/>
      <strong>Native Incognito / Private Mode</strong><br/>
      <sub>Open one-off private windows with <code>⇧↩</code> / <code>⇧+Click</code> (free forever) or configure default incognito rules per folder or bookmark.</sub>
    </td>
    <td width="50%" valign="top">
      <img src="./docs/assets/shot-delete-guard-en.webp" alt="Mass-deletion guard intercepting 45 sudden bookmark deletions" width="100%" />
      <br/><br/>
      <strong>Uncompromising Data Safety</strong><br/>
      <sub>Mass-deletion guard intercepts sudden wipes before they spread, backed by pre-merge raw HTML backups, 30-day trash, and daily snapshots.</sub>
    </td>
  </tr>
</table>

<details>
  <summary><strong>More screenshots: Unified Top Sites &amp; Organize Center</strong></summary>
  <br/>
  <table>
    <tr>
      <td width="50%" valign="top">
        <img src="./docs/assets/shot-topsites-en.webp" alt="Unified Top Sites dashboard across browsers" width="100%" />
        <br/><br/>
        <strong>Unified Top Sites</strong><br/>
        <sub>Combines pinned sites and browser Top Sites rankings across browsers—URLs and titles only, never browsing history.</sub>
      </td>
      <td width="50%" valign="top">
        <img src="./docs/assets/shot-cleanup-en.webp" alt="Organize Center duplicate detection and one-click merge" width="100%" />
        <br/><br/>
        <strong>Organize &amp; Duplicate Cleanup Center</strong><br/>
        <sub>Normalizes tracking parameters (such as <code>utm_*</code>) to detect exact duplicates and merge them in one click with automatic safety snapshots.</sub>
      </td>
    </tr>
  </table>
</details>

### Key Capabilities at a Glance

- **One Local Library Across All Your Browsers**: Real-time bidirectional sync across **9 verified macOS browsers** (Chrome, Edge, Firefox, Brave, Opera, Tabbit, Quark, Ego Lite, Zen) + **read-only local Safari access** (zero conflict with iCloud).
- **Instant Global Launcher (`⌥⌘G`)**: Sub-50ms local FTS5 keyword search + built-in offline semantic search (`bge-small-zh` int8 ONNX) with macOS 15+ native offline cross-language translation.
- **Smart Browser Routing & Incognito Control**: Route by folder, individual bookmark, or Top Site; open one-off (`⇧↩`) or default incognito/private windows; switch to already-open tabs with zero reload.
- **Uncompromising Data Safety**: Untouched pre-merge HTML backups per browser, batch-deletion guard, 30-day trash, daily automatic snapshots, and standard HTML export anytime (zero lock-in).

---

## Why This Repository Exists (Open-Audit Architecture)

Bookmark managers ask for sensitive permissions—such as browser bookmark access, optional open-tab switching (`tabs`), and macOS Full Disk Access for Safari. **You shouldn't have to take "zero telemetry" on faith.**

Gogems follows a **closed-source native desktop core + open-audit browser boundary** model:

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/arch-en-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./docs/assets/arch-en-light.svg" />
    <img src="./docs/assets/arch-en-light.svg" alt="Gogems Local-First Architecture and Open-Audit Trust Boundary" width="100%" />
  </picture>
</p>

| Component | Source Status | What You Can Verify Here |
|---|---|---|
| **Browser Extensions** (`extensions/`) | ![Open Source](https://img.shields.io/badge/Apache--2.0-10b981) | Every line running inside Chrome, Edge, Firefox, Brave, Opera, Zen, etc.—reproducibly buildable to verify against official store packages. |
| **Firefox / Zen Native Bridge** (`bridge/`) | ![Open Source](https://img.shields.io/badge/Apache--2.0-10b981) | 169-line (156 non-empty), zero-dependency Rust source bridging Firefox/Zen `stdin/stdout` to local `0600` Unix domain sockets. |
| **Local IPC Protocol & Network Manifest** (`audit/`) | ![Public Spec](https://img.shields.io/badge/Public%20Spec-2563eb) | Complete WebSocket / Native Messaging message schema, all 5 outbound network request types, and step-by-step macOS runtime verification commands. |
| **macOS Desktop App** (`Gogems.app`) | ![Notarized](https://img.shields.io/badge/Proprietary%20%C2%B7%20Notarized-5856D6) | Native Rust + SwiftUI engine; verifiable via Apple Developer ID notarization, `lsof`, Little Snitch / `nettop`, and published `SHA256SUMS.txt`. |

> [!TIP]
> **60-Second Zero-Trust Verification**: Follow [`audit/PRIVACY_AUDIT.md`](./audit/PRIVACY_AUDIT.md) to verify independently that Gogems listens strictly on `127.0.0.1`, sends zero analytics, keeps tab matching inside browser memory, and matches the official store extension bundles file-for-file.

---

## Fair Pricing, Anti-Subscription

| Plan | Price | What's Included |
|---|---|---|
| **Free Forever** | **$0** | **2 active browsers** with real-time sync, global launcher (`⌥⌘G`), one-off incognito (`⇧↩`), and the full data-safety baseline (pre-merge backups, delete guard, 30-day trash, HTML export). |
| **Pro Buyout** | **Early-bird $19 one-time**<br/><sub>First 300 seats, then $29 · 3 Macs</sub> | **14-day no-card full trial** built in. Unlimited browsers, offline semantic search, per-folder routing, default incognito rules, open-tab switching, and Cleanup Center. |

> [!NOTE]
> Initial Pro activation fetches your local offline credential. Afterward, Gogems only performs occasional silent license-status checks when online (never uploading bookmarks or usage data) and continues working normally completely offline.

---

## Download & Install

> [!IMPORTANT]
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

| Store | Status | Gogems Bookmark Sync (Main) | Gogems New Tab (Optional) |
|---|---|---|---|
| **Chrome Web Store**<br/><sub>Chrome, Brave, Opera, Tabbit, Quark, Ego Lite</sub> | ![Live](https://img.shields.io/badge/Live-10b981) | [Install from Chrome Web Store](https://chromewebstore.google.com/detail/gogems-bookmark-sync/madjgeajejfbdbdmdpggildckhabbfka)<br/>`madjgeajejfbdbdmdpggildckhabbfka` | [Install New Tab](https://chromewebstore.google.com/detail/gogems-new-tab/djhpnofbafbgekkpnjpglodmdlhhchjn)<br/>`djhpnofbafbgekkpnjpglodmdlhhchjn` |
| **Microsoft Edge Add-ons**<br/><sub>Microsoft Edge</sub> | ![Live](https://img.shields.io/badge/Live-10b981) | [Install from Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/fikkgapeonliilgldedkfhgnldaagkmg)<br/>`fikkgapeonliilgldedkfhgnldaagkmg` | [Install New Tab](https://microsoftedge.microsoft.com/addons/detail/ogcmffekhgdfpfnlpljmodlemhcigpjf)<br/>`ogcmffekhgdfpfnlpljmodlemhcigpjf` |
| **Firefox AMO**<br/><sub>Firefox, Zen Browser</sub> | ![In Review](https://img.shields.io/badge/In%20Review-f59e0b) | [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/gogems-bookmark-sync/)<br/>`gogems-main@gogems.app` | [New Tab](https://addons.mozilla.org/firefox/addon/gogems-new-tab/)<br/>`gogems-newtab@gogems.app` |

---

## Supported Browsers (Verified Matrix)

| Tier | Browsers | Sync Channel | Incognito Opening |
|---|---|---|---|
| ![Real-Time 2-Way](https://img.shields.io/badge/Real--Time%202--Way-10b981) | **Chrome, Edge, Firefox, Brave, Opera\*, Tabbit, Quark, Ego Lite, Zen\*** | Local WebSocket (`127.0.0.1`) or Native Messaging (`0600` Unix socket) | Supported (Extension API + Native CLI) |
| ![Read-Only](https://img.shields.io/badge/Local%20Read--Only-2563eb) | **Safari** | Reads `~/Library/Safari/Bookmarks.plist` read-only (never modifies file) | N/A (Safari lacks external private-window API) |
| ![HTML Sync](https://img.shields.io/badge/HTML%20Import%2FExport-64748b) | **Vivaldi, Dia, Perplexity Comet, ChatGPT Atlas, Doubao & others** | Standard HTML bookmark import/export until full isolated verification | — |

<sub>\*Opera syncs standard bookmark roots and excludes proprietary Speed Dials/Pinboards (does not allow New Tab override). Zen syncs standard Firefox Places bookmarks without touching Pinned Tabs/Essentials. See <a href="./docs/BROWSER_COMPATIBILITY.md"><code>docs/BROWSER_COMPATIBILITY.md</code></a> for details.</sub>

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

Zero external crates—inspect all **169 lines** (156 non-empty lines) in 2 minutes: [`bridge/src/main.rs`](./bridge/src/main.rs).

---

## Feedback, Community & Support

<p>
  <a href="https://gogems.app"><img src="https://img.shields.io/badge/Website-gogems.app-5856D6" alt="Website" /></a>
  <a href="https://x.com/Zedom_AI"><img src="https://img.shields.io/badge/X-@Zedom__AI-111827?logo=x&amp;logoColor=white" alt="X @Zedom_AI" /></a>
  <a href="https://t.me/+l4KU_Fx4D205NmVl"><img src="https://img.shields.io/badge/Telegram-Product%20Group-26A5E4?logo=telegram&amp;logoColor=white" alt="Telegram Product Group" /></a>
  <a href="https://license.gogems.app/portal"><img src="https://img.shields.io/badge/License%20Portal-Manage%20Devices-10b981" alt="License Portal" /></a>
  <a href="mailto:support@gogems.app"><img src="https://img.shields.io/badge/Email-support%40gogems.app-475569" alt="Email Support" /></a>
</p>

- **Bug reports & feature ideas**: [Open an Issue](https://github.com/gogems-app/gogems/issues/new/choose)
- **Request support for a new browser**: [Browser Compatibility Request](https://github.com/gogems-app/gogems/issues/new?template=browser_request.yml)
- **Privacy / security questions**: [`audit/PRIVACY_AUDIT.md`](./audit/PRIVACY_AUDIT.md) or email [support@gogems.app](mailto:support@gogems.app)
- **License & Device Portal**: [https://license.gogems.app/portal](https://license.gogems.app/portal)

---

## License

- Open-source audit components in this repository (`extensions/`, `bridge/`, `audit/`, `docs/`) are licensed under the **Apache License 2.0** ([`LICENSE`](./LICENSE)).
- The **Gogems** name, gem logo, and official extension identities are reserved trademarks ([`TRADEMARK.md`](./TRADEMARK.md)).
- The compiled macOS desktop application `Gogems.app` is proprietary software ([Terms of Service](https://gogems.app/terms)).

<p align="center">
  <sub>Local-first bookmark management for macOS · <a href="#readme-top">Back to top ↑</a></sub>
</p>
