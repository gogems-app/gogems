# Local IPC Protocol Specification (`v1`)

This specification documents the complete local communication protocol between Gogems browser extensions (`extensions/`) and the Gogems macOS desktop core, corresponding 1:1 with [`extensions/src/shared/protocol.ts`](../extensions/src/shared/protocol.ts) and [`extensions/src/shared/transport.ts`](../extensions/src/shared/transport.ts).

---

## 1. Transport & Authentication Security

### Chromium Family (Chrome, Edge, Brave, Opera, Tabbit, Quark, Ego Lite)
- **Endpoint**: Loopback WebSocket `ws://127.0.0.1:47321` (fallback scan `47322–47330`). Never binds to LAN or public interfaces.
- **Origin & Role Enforcement**: The desktop WebSocket server strictly validates the `Origin` header (`chrome-extension://<trusted-id>`) and verifies that the extension ID belongs to the claimed role (`main` vs `newtab`). Regular websites and untrusted extensions are rejected at handshake.
- **Token Auth**: Pairing issues a 256-bit random token stored locally inside browser extension storage; the desktop database stores only its SHA-256 hash.
- **Keepalive**: 20-second `ping` / `pong` heartbeat to keep Manifest V3 service workers responsive.

### Gecko Family (Firefox, Zen Browser)
- **Endpoint**: Native Messaging host `com.gogems.bridge` ([`bridge/src/main.rs`](../bridge/src/main.rs), 169 lines / 156 non-empty) bridging 4-byte little-endian length-prefixed JSON frames on `stdin`/`stdout` to newline-delimited JSON on `~/Library/Application Support/Gogems/gogems-{main,newtab}.sock` (`0600`).
- **Allowlist**: The Native Messaging host manifest permits only `gogems-main@gogems.app` and `gogems-newtab@gogems.app`.
- **Frame Cap**: Downlink frames to the extension are capped at `1 MiB` (`MAX_NM_MSG_BYTES`).

### Privilege Isolation (`newtab_readonly`)
- The standalone **Gogems New Tab** extension is issued a restricted `newtab_readonly` token scope.
- It never requests `bookmarks`, `tabs`, or `topSites` permissions, and any write operation (`op`, `tree_chunk`, `set_bookmark_prefs`, etc.) sent under a `newtab_readonly` token is rejected by the desktop core.

---

## 2. Client → Desktop Messages (`ClientMessage`)

| Message `type` | Purpose | Privacy / Boundary Notes |
|---|---|---|
| `pair_request` | Request initial pairing (`browser_kind`, `browser_name`, `browser_version`, `extension_role`, `verify_code`) | Runs locally; requires explicit user approval or active desktop-initiated 10-minute pairing window |
| `auth` | Authenticate an already-paired extension using local token | Sends only local token, extension/browser version, and `bookmarks_ready` flag |
| `op` | Incremental bookmark change (`create`, `update`, `move`, `remove`, `reorder`) | Mirrors browser bookmark events into the local SQLite database |
| `ack` | Acknowledge application of a desktop-pushed `op` | Returns `op_id`, `ok`, `new_native_id`, `error` |
| `tree_chunk` | Chunked full bookmark tree snapshot (`TREE_CHUNK_SIZE = 1500`) | Used only for `initial_merge`, `reconcile`, or consistency checks |
| `tree_hash` | Lightweight SHA-256 bookmark tree digest + `node_count` | Verifies local convergence without transferring full trees |
| `search` | Query the unified local library from popup or New Tab | Handled locally by FTS5 + local semantic index |
| `search_web_in_target` | Request opening a fallback web search in the target browser | Triggered only on explicit user action |
| `suggest_folders` | Suggest destination folders when saving the current tab | Computed locally |
| `bookmark_sync_status` | Query per-browser sync status for a bookmarked page | Local status only |
| `get_bookmark_prefs` / `set_bookmark_prefs` | Read or update per-bookmark browser routing & incognito preference | Stored locally in SQLite |
| `top_sites_report` | Report browser Top Sites (`url`, `title`, `rank`) | **Opt-in only**: sent only if the user grants optional `topSites` permission and enables Top Sites recommendation |
| `opened` | Notify local desktop engine that a bookmark/Top Site was opened (`url`, `via`) | Used locally to update Top Sites frequency; **skipped for incognito opens** |
| `open_in_target` | Ask desktop to route/open a bookmark in its configured browser (normal or incognito) | Local IPC routing only |
| `check_open_urls_proxy` | Ask desktop to check whether up to 20 search candidates are open in another paired browser | Desktop proxies only candidate URLs, never full tab lists |
| `open_url_result` / `search_web_result` | Result of a desktop-initiated open or web search | Returns `switched`, `tab_id`, `has_tabs_permission`, `error` |
| `check_open_urls_result` | Result of local in-memory open-tab matching | **Returns only `matched_ids` + boolean `has_tabs_permission`; unrelated tab URLs never leave the browser** |
| `tabs_permission_status` | Inform desktop whether optional `tabs` permission is currently granted | Boolean flag only |
| `ping` | Local keepalive heartbeat | `{ type: "ping", v: 1, ts }` |

---

## 3. Desktop → Client Messages (`ServerMessage`)

| Message `type` | Purpose |
|---|---|
| `pair_pending` / `pair_result` | Pairing confirmation state and issued local token + `token_scope` |
| `auth_result` | Auth acknowledgement, language, available browser list, and read-only UI flags (`paused_by_plan`, `is_pro_unlocked`) |
| `op` / `ack` | Push local library changes to the browser and acknowledge extension-originated ops |
| `request_tree` | Request a chunked bookmark tree snapshot for merge/reconcile/consistency check |
| `batch_hold` | Notify extension when batch-deletion or large-import protection holds changes for user review |
| `open_url` / `search_web` | Instruct extension to activate an existing tab, open URL(s) in normal/incognito window, or run default browser search |
| `check_open_urls` | Ask extension to check candidate URLs strictly in memory (`exact` or `origin` match mode) |
| `open_extension_page` | Open an internal extension page (e.g. pairing welcome or optional permission explanation card) |
| `open_in_target_result` / `check_open_urls_proxy_result` | Response to extension-initiated cross-browser routing or open-tab probe |
| `search_result` / `suggest_folders_result` / `bookmark_sync_status_result` / `bookmark_prefs_result` / `set_bookmark_prefs_result` | Query responses for popup and New Tab UI |
| `top_sites` / `settings_sync` / `sync_status` | Local UI cache sync (Top Sites list, UI language, `reuse_open_tab`, sync progress, and read-only plan display flags) |
| `pong` / `error` | Heartbeat reply and structured error codes |
