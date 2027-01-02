# Security & Privacy Policy

Gogems is built on a **local-first, zero-account, zero-cloud, zero-telemetry** architecture.

## What Is Open-Source in This Repository

To allow full independent verification of every component that runs inside your browsers or bridges browser processes to the local desktop app, we publish:

- **`extensions/`** — Complete source code for the official Chrome / Edge / Firefox main bookmark-sync extension and standalone New Tab extension.
- **`bridge/`** — Complete, 169-line (156 non-empty), zero-dependency Rust source code for `gogems-bridge`, the Native Messaging helper used by Firefox and Zen Browser.
- **`audit/`** — Complete local IPC protocol specification, full outbound network manifest, automated privacy invariant checks, and reproducible extension verification scripts.

The macOS desktop core (`Gogems.app`) is closed-source and signed/notarized with Apple Developer ID. You can independently verify its runtime behavior (loopback-only listener, zero telemetry, offline license verification, code signature) by following [`audit/PRIVACY_AUDIT.md`](./audit/PRIVACY_AUDIT.md).

## Security Boundaries We Enforce

1. **Loopback-only local IPC**: Chromium extensions communicate exclusively with `ws://127.0.0.1:47321–47330` (never bound to LAN or public interfaces), authenticated with exact `chrome-extension://` Origin checks and a 256-bit random token (stored server-side only as SHA-256).
2. **User-only Unix socket for Gecko**: Firefox / Zen communicate through `com.gogems.bridge` over `~/Library/Application Support/Gogems/gogems-{main,newtab}.sock` (`0600` permissions), restricted to official extension IDs `gogems-main@gogems.app` and `gogems-newtab@gogems.app`.
3. **Read-only New Tab isolation**: The standalone Gogems New Tab extension requests neither `bookmarks`, `tabs`, nor `topSites`, receives a restricted `newtab_readonly` token, and all write operations from it are rejected by the desktop core.
4. **In-memory tab matching**: Optional `tabs` permission matches candidate URLs strictly inside browser extension memory; unrelated open tab URLs never leave the browser, are never written to disk, and are never logged.
5. **Safari read-only scope**: Optional Full Disk Access for Safari strictly reads `~/Library/Safari/Bookmarks.plist` in read-only mode and never modifies Safari files or accesses Safari History/Cookies.
6. **Signed releases & updates**: Official `.dmg` and in-app update `.zip` packages are Apple Developer ID signed & notarized, backed by Ed25519-signed update manifests and SHA-256 verification.

## Reporting a Vulnerability or Privacy Concern

If you discover a security vulnerability, unexpected outbound connection, or permission boundary issue:

- **Email**: [support@gogems.app](mailto:support@gogems.app) (include reproduction steps, macOS version, Gogems version, and browser version).
- **Do not** publicly disclose exploitable vulnerabilities before we have had a chance to investigate and patch them.
- For general privacy audit questions or reproducible build discussions, feel free to open a [GitHub Issue](https://github.com/gogems-app/gogems/issues/new/choose).
