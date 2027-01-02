# Outbound Network Manifest

This document discloses **every** outbound network request that Gogems for macOS (`Gogems.app`) and its official browser extensions can initiate. This manifest stays strictly synchronized with the [Gogems Privacy Policy](https://gogems.app/privacy).

> **Zero Telemetry Guarantee**: Neither `Gogems.app`, the browser extensions, `gogems-bridge`, nor `gogems.app` embeds analytics SDKs (Google Analytics, Mixpanel, PostHog, Sentry, Firebase, etc.), advertising identifiers, or background crash uploaders.

---

## 1. Browser Extensions (`extensions/`) & Native Bridge (`bridge/`)

| Component | Allowed Target | External Internet Requests |
|---|---|---|
| Chromium Extensions (Main & New Tab) | `ws://127.0.0.1:47321–47330` | **Zero** background requests. UI `<img src="{bookmarkOrigin}/favicon.ico">` only loads favicons inside the popup/newtab when open; fallback search opens a standard search engine tab only when the user explicitly submits a web search. |
| Firefox / Zen Extensions (Main & New Tab) | Native Messaging host `com.gogems.bridge` | **Zero** network sockets or HTTP calls. |
| `gogems-bridge` (`bridge/src/main.rs`, 169 lines / 156 non-empty) | Local Unix sockets `~/Library/Application Support/Gogems/gogems-{main,newtab}.sock` (`0600`) | **Zero** network capability (pure `std::io` + `UnixStream`). |

---

## 2. macOS Desktop Application (`Gogems.app`)

Aside from the **5 explicit, user-controllable categories** listed below, `Gogems.app` initiates **no** external network connections:

| # | Category | Destination | User Control | Data Transmitted & Safeguards |
|---|---|---|---|---|
| 1 | **Webpage Title, Summary & Favicon Fetch** | Directly to your bookmarked public URLs | Toggleable in Settings | Read-only HTTP GET without cookies and without executing JS. Cross-language summary translation runs **100% offline** via macOS 15+ native `NaturalLanguage` + `Translation` frameworks. Private, loopback, and intranet hosts (including DNS resolution and redirect targets) are blocked by default. |
| 2 | **Dead-Link Checks** | Directly to your bookmarked public URLs (plus Wayback Machine only if you click "View Archive") | Adjustable frequency / toggleable in Settings | Read-only reachability check on public URLs. Clicking "View Archive" simply opens the public Wayback Machine page in your browser. |
| 3 | **Optional AI Categorization** | Disabled by default; local Ollama (`127.0.0.1`) is 100% offline, or your own configured LLM API endpoint | Opt-in only; requires explicit confirmation | Before sending anything to a cloud LLM you configure, Gogems previews a real sample request payload. Sends only selected titles, URLs, short summaries, and folder names (`javascript:` / `data:` URLs redacted; **personal notes are never sent**). |
| 4 | **App Update Checks** | `https://license.gogems.app/v1/updates/macos.json` and signed update archive on `https://dl.gogems.app/` | Toggleable in Settings (auto-check can be turned off) | Fetches a static Ed25519-signed release manifest. Downloads occur only after Ed25519 signature verification and user confirmation, followed by SHA-256 and macOS `Security.framework` Team ID + code-signature verification. |
| 5 | **Pro License Activation, Status Sync & Deactivation** | `https://license.gogems.app` (`/v1/license/activate`, `/v1/license/verify`, `/v1/license/deactivate`) | Only for users who enter a Pro license key | Transmits only license credentials, device display name, and an anonymous hardware identifier (never bookmarks or usage data). Initial activation fetches a local offline license credential; afterward, Gogems only performs occasional silent license-status checks when online (to handle refunds or remote unbinding) and continues working normally completely offline. Web remote unbinding has basic anti-abuse rate limits; in-app deactivation is unlimited. |

---

## 3. Verifying Public Endpoints Yourself

You can inspect the live public read-only endpoints directly with `curl`:

```bash
# Public health endpoint
curl -s https://license.gogems.app/health

# Public Ed25519-signed macOS update manifest (returns signed release payload when an update is published)
curl -s https://license.gogems.app/v1/updates/macos.json
```

If you observe any unexpected network connection from `Gogems.app` or its extensions outside the table above, please report it immediately via [`SECURITY.md`](../SECURITY.md) or [open an Audit Issue](https://github.com/gogems-app/gogems/issues/new?template=privacy_audit.yml).
