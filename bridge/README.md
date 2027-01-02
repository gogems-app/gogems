# `gogems-bridge` — Firefox / Zen Native Messaging Helper

This directory contains the complete source code for `gogems-bridge`, the standalone native messaging executable bundled inside `Gogems.app/Contents/MacOS/gogems-bridge` for **Firefox** and **Zen Browser**.

## Why Open-Source This Helper?

Firefox and Zen extensions require the `nativeMessaging` permission to communicate with a local desktop app without opening a network port. Publishing the entire **169-line** (**156 non-empty lines**) source lets any user or AMO reviewer verify in two minutes that the helper does **nothing** beyond forwarding framed JSON messages over a local user-only Unix socket:

```text
Firefox / Zen Extension
   │  stdin / stdout (4-byte little-endian length-prefixed JSON, max 1 MiB downlink)
   ▼
gogems-bridge (169 lines · 156 non-empty · Rust std only · 0 external crates · 0 network sockets)
   │  newline-delimited JSON
   ▼
~/Library/Application Support/Gogems/gogems-{main,newtab}.sock (0600 permissions)
   │
   ▼
Gogems.app (local macOS desktop engine)
```

## Security Properties

- **Compact, auditable size**: 169 total lines (156 non-empty lines) in [`src/main.rs`](./src/main.rs), including unit tests.
- **Zero external dependencies**: `[dependencies]` in [`Cargo.toml`](./Cargo.toml) is empty.
- **Zero network capability**: Uses only `std::io`, `std::os::unix::net::UnixStream`, and `std::thread`.
- **Zero persistence or parsing**: Never reads/writes files, never logs bookmarks, and never inspects payload contents.
- **Strict caller allowlist**: macOS Native Messaging host manifests allow only `gogems-main@gogems.app` and `gogems-newtab@gogems.app`.

## Independent Build

Requires standard Rust toolchain (`rustup` / `cargo`, edition 2021):

```bash
cargo build --release
```

Universal macOS binary (`arm64` + `x86_64`):

```bash
cargo build --release --target aarch64-apple-darwin
cargo build --release --target x86_64-apple-darwin
lipo -create \
  target/aarch64-apple-darwin/release/gogems-bridge \
  target/x86_64-apple-darwin/release/gogems-bridge \
  -output gogems-bridge-universal
```
