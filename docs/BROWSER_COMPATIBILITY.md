# Browser Compatibility Matrix (macOS)

Gogems only enables real-time two-way sync for browsers that have passed full isolated end-to-end verification (initial merge, CRUD, ordering, deep deletes, echo suppression, offline reconnect, batch-deletion protection, and zero-diff reconciliation).

---

## 1. Real-Time Two-Way Sync (9 Verified Browsers)

| Browser | Engine / Channel | Main Extension | New Tab Extension | Incognito / Private Opening | Notes & Boundaries |
|---|---|---|---|---|---|
| **Google Chrome** | Chromium · `127.0.0.1` WS | Supported | Supported | Supported (API + `--incognito`) | Supports multiple Profiles |
| **Microsoft Edge** | Chromium · `127.0.0.1` WS | Supported | Supported | Supported (API + `--inprivate`) | Supports multiple Profiles |
| **Firefox** | Gecko · Native Messaging (`gogems-bridge`) | Supported | Supported | Supported (`-private-window`) | Uses `0600` Unix domain socket; no network port |
| **Brave** | Chromium · `127.0.0.1` WS | Supported | Supported | Supported (API + `--incognito`) | Full two-way sync & incognito verified |
| **Opera** | Chromium · `127.0.0.1` WS | Supported | Not supported* | Supported (API + `--private`) | Syncs standard roots (`Bookmarks Bar`, `Imported Bookmarks`), automatically excludes proprietary Speed Dials / Pinboards / Unsorted; *Opera blocks third-party `newtab` override |
| **Tabbit** | Chromium · `127.0.0.1` WS | Supported | Supported | Supported | Standard Chromium bookmark roots |
| **Quark (夸克)** | Chromium · `127.0.0.1` WS | Supported | Supported | Supported | Built-in promotional seeds protected by batch guard |
| **Ego Lite** | Chromium · `127.0.0.1` WS | Supported | Supported | Supported | Standard Chromium bookmark roots |
| **Zen Browser** | Gecko · Native Messaging (`gogems-bridge`) | Supported | Supported | Supported | Syncs standard Firefox Places bookmarks (Toolbar / Menu / Other); never touches Zen Pinned Tabs, Essentials, or Tab Folders |

---

## 2. Local Read-Only Integration

| Browser | Channel | Sync Mode | Notes & Boundaries |
|---|---|---|---|
| **Safari** | Local file read (`~/Library/Safari/Bookmarks.plist`) | **Read-Only** | Requires optional macOS Full Disk Access. Never writes back to Safari's `Bookmarks.plist`, guaranteeing zero conflict with iCloud Safari sync. No Safari extension required. Safari does not expose an external private-window launch API. |

---

## 3. HTML Import / Export (Unverified or Closed-Extension Browsers)

| Browser | Current Mode | Reason |
|---|---|---|
| **Vivaldi, Dia, Perplexity Comet, ChatGPT Atlas, Chromium & others** | HTML Import / Export | Pending full isolated two-way regression verification before enabling live sync |
| **Doubao (豆包 macOS)** | HTML Import / Export | No standalone macOS browser with open third-party extension support |

> **Want us to prioritize another macOS browser?** Open a [Browser Compatibility Request](https://github.com/gogems-app/gogems/issues/new?template=browser_request.yml) and upvote existing threads.
