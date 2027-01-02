<p align="right"><strong>English</strong> · <a href="./PRIVACY_AUDIT.zh-CN.md">简体中文</a></p>

# Privacy & Security Audit Guide ("Don't Trust, Verify")

This guide gives you concrete, reproducible commands to independently verify Gogems' local-first, zero-telemetry architecture—covering both the **open-source browser boundary** (`extensions/` + `bridge/`) and the **closed-source macOS desktop app** (`Gogems.app`).

---

## 1. Verify the Open-Source Browser Extensions

### 1.1 Automated Static Privacy Invariants

Clone this repository and run the full build + invariant suite:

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

`audit/check-privacy-invariants.mjs` statically verifies that:
- `extensions/src/` contains **zero** calls to `fetch()`, `XMLHttpRequest`, `navigator.sendBeacon()`, or `EventSource`.
- Every `WebSocket` connection targets loopback `ws://127.0.0.1:` only.
- Neither the main extension nor the New Tab extension declares any `host_permissions`, `<all_urls>`, or weakened `content_security_policy`.
- `tabs` and `topSites` appear strictly in `optional_permissions` of the main extension (never in required `permissions`).
- The standalone New Tab extension requests **none** of `bookmarks`, `tabs`, or `topSites`.

### 1.2 Reproducible Build Check Against Official Store / Release Packages

Zip archives embed file timestamps, so raw archive hashes can differ across machines. Instead, every official GitHub Release publishes `EXTENSION_FILES_SHA256.txt` listing the deterministic SHA-256 of every individual file inside each of the 6 store `.zip` bundles.

After running `npm run package:stores` locally, verify every file matches 100% byte-for-byte:

```bash
node audit/verify-extension.mjs --verify path/to/EXTENSION_FILES_SHA256.txt
```

Or directly compare a locally built `.zip` against an archive extracted from a browser store:

```bash
node audit/verify-extension.mjs --compare extensions/release/gogems-main-firefox-v1.0.0.21.zip /path/to/store-downloaded.xpi
```

### 1.3 Transparent Note on UI-Only `isProUnlocked` / `paused_by_plan` Fields

When reading [`extensions/src/popup/App.vue`](../extensions/src/popup/App.vue) and [`extensions/src/background/index.ts`](../extensions/src/background/index.ts), you will notice read-only UI flags (`is_pro_unlocked`, `paused_by_plan`).

- **What they do**: They are read-only display states sent over local loopback IPC by the desktop app so the extension popup can show a lock/PRO badge or indicate when a 3rd browser is paused on the Free tier.
- **What they do NOT do**: The extensions contain **zero** license verification, cryptographic keys, payment code, or external API calls. All entitlement checks are enforced offline by the desktop core; modifying the extension UI does not bypass desktop-side limits.

### 1.4 Inspect In-Memory Tab Matching (`tabs` Optional Permission)

Inspect [`extensions/src/background/index.ts`](../extensions/src/background/index.ts) and [`extensions/src/shared/tabMatch.ts`](../extensions/src/shared/tabMatch.ts):
- When the desktop app sends `check_open_urls` (up to 20 search candidates), the extension queries normal-window tabs strictly inside browser memory and returns **only matched candidate IDs** (`check_open_urls_result`).
- Unrelated open tab URLs never cross the local IPC boundary, are never written to storage, and are never logged.

---

## 2. Verify the 169-Line Firefox / Zen Native Messaging Bridge

Read the entire **169-line** (**156 non-empty lines**) file [`bridge/src/main.rs`](../bridge/src/main.rs) and [`bridge/Cargo.toml`](../bridge/Cargo.toml):
- **Zero external dependencies** (`[dependencies]` is empty).
- Uses only Rust `std` (`std::io`, `std::os::unix::net::UnixStream`).
- Contains zero TCP/UDP sockets, zero HTTP/DNS code, and zero file writes—only length-prefixed `stdin/stdout` ↔ `~/Library/Application Support/Gogems/gogems.sock` forwarding.

Verify the installed macOS Native Messaging host manifest restricts access solely to Gogems' two official Gecko IDs:

```bash
cat ~/Library/Application\ Support/Mozilla/NativeMessagingHosts/com.gogems.bridge.json
```

Expected `allowed_extensions`: `["gogems-main@gogems.app", "gogems-newtab@gogems.app"]`.

---

## 3. Independently Audit the Closed-Source `Gogems.app` Desktop Runtime

Even though `Gogems.app` is proprietary, macOS gives you full visibility into its sockets, permissions, linked libraries, and outbound traffic.

### 3.1 Verify Loopback-Only Listener (Unreachable from LAN / Internet)

```bash
lsof -iTCP -sTCP:LISTEN -nP | grep -i gogems
```

Expected output: listens strictly on `127.0.0.1:47321` (or fallback `47322–47330`), never `*:PORT` or `0.0.0.0`.

### 3.2 Verify User-Only Unix Socket & Local File Permissions

```bash
ls -la ~/Library/Application\ Support/Gogems/gogems.sock
```

Expected permissions: `srw-------` (`0600`, readable/writable exclusively by your macOS user account).

### 3.3 Verify Code Signature, Apple Notarization & Linked Frameworks

```bash
# Confirm Apple Developer ID signature and notarization
codesign -dv --verbose=4 /Applications/Gogems.app
spctl -a -vv /Applications/Gogems.app

# Inspect dynamically linked libraries (confirm no Sentry / Firebase / analytics frameworks)
otool -L /Applications/Gogems.app/Contents/MacOS/Gogems
```

### 3.4 Verify Zero Telemetry with Little Snitch / LuLu / `nettop`

See [`NETWORK_MANIFEST.md`](./NETWORK_MANIFEST.md) for the complete list of all 5 user-controllable outbound request categories.

To test **100% offline operation**:
1. Disable **Automatic Updates**, **Webpage Metadata/Favicon Fetch**, and **Dead-Link Checks** in Gogems Settings (and do not configure a cloud LLM API key).
2. Monitor outbound traffic with Little Snitch, Objective-See LuLu, or `nettop -p $(pgrep -x Gogems)`.
3. Sync bookmarks across browsers, run `⌥⌘G` semantic search, organize folders, and switch tabs—**0 outbound bytes** are transmitted.
4. For Pro license holders: after initial activation fetches your local offline license credential, you can disconnect Wi-Fi completely and restart `Gogems.app`—Pro continues working normally completely offline (occasional silent status checks only happen when online to handle refunds or remote unbinding, never uploading bookmarks or usage data).

### 3.5 Verify Default Logs Contain No URLs or Bookmark Titles

```bash
ls -la ~/Library/Logs/Gogems/
```

Unless you explicitly enable verbose diagnostic logging in Settings, log lines record internal node IDs (`gid`) and operation types rather than bookmark titles or URLs.

### 3.6 Verify Safari Read-Only Scope

If you grant optional Full Disk Access for Safari, verify the modification timestamp (`mtime`) and checksum of `~/Library/Safari/Bookmarks.plist` before and after syncing/editing bookmarks in other browsers:

```bash
stat -f "%Sm %z %N" ~/Library/Safari/Bookmarks.plist
shasum -a 256 ~/Library/Safari/Bookmarks.plist
```

Gogems never writes to `~/Library/Safari/Bookmarks.plist` in the current release; its checksum remains unchanged.
