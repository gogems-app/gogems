# Gogems Browser Extensions (Open-Audit Source)

This directory contains the complete, reproducible source code for Gogems' official Manifest V3 browser extensions:

1. **Gogems Bookmark Sync (`main`)** — Chrome, Edge (Chromium) & Firefox / Zen (Gecko)
2. **Gogems New Tab (`newtab`)** — Chrome, Edge (Chromium) & Firefox / Zen (Gecko), isolated read-only companion extension

## Requirements

- **Node.js 22+** (LTS) and **npm 10+**
- `zip` and `unzip` (pre-installed on macOS and standard Linux CI images)

## Build & Test Commands (Also for Firefox AMO / Store Reviewers)

```bash
# 1. Install exact pinned dependencies from package-lock.json
npm ci

# 2. TypeScript typecheck
npm run typecheck

# 3. Run unit tests (sync delivery, tree verification, in-memory tab matching)
npm run test:delivery
npm run test:trees
npm run test:match

# 4. Build all 4 targets (chrome, firefox, chrome-newtab, firefox-newtab)
#    and package all 6 store-ready .zip archives into extensions/release/
npm run package:stores
```

To reproduce a specific build number (four-segment manifest version `<version>.<build>`):

```bash
BUILD_NUMBER=16 npm run package:stores
```

### Output Artifacts (`extensions/release/`)

- `gogems-main-chrome-v<ver>.zip` — Chrome Web Store (`manifest.key` stripped)
- `gogems-main-edge-v<ver>.zip` — Microsoft Edge Add-ons (`manifest.key` stripped)
- `gogems-main-firefox-v<ver>.zip` — Firefox AMO (`gogems-main@gogems.app`)
- `gogems-newtab-chrome-v<ver>.zip` — Chrome Web Store (`manifest.key` stripped)
- `gogems-newtab-edge-v<ver>.zip` — Microsoft Edge Add-ons (`manifest.key` stripped)
- `gogems-newtab-firefox-v<ver>.zip` — Firefox AMO (`gogems-newtab@gogems.app`)
- `SHA256SUMS.txt` — Archive checksums

### Official Store Identities

| Store | Status | Main (`Gogems Bookmark Sync`) | New Tab (`Gogems New Tab`) |
|---|---|---|---|
| **Chrome Web Store** | **Live** | [`madjgeajejfbdbdmdpggildckhabbfka`](https://chromewebstore.google.com/detail/gogems-bookmark-sync/madjgeajejfbdbdmdpggildckhabbfka) | [`djhpnofbafbgekkpnjpglodmdlhhchjn`](https://chromewebstore.google.com/detail/gogems-new-tab/djhpnofbafbgekkpnjpglodmdlhhchjn) |
| **Microsoft Edge Add-ons** | **Live** | [`fikkgapeonliilgldedkfhgnldaagkmg`](https://microsoftedge.microsoft.com/addons/detail/fikkgapeonliilgldedkfhgnldaagkmg) | [`ogcmffekhgdfpfnlpljmodlemhcigpjf`](https://microsoftedge.microsoft.com/addons/detail/ogcmffekhgdfpfnlpljmodlemhcigpjf) |
| **Firefox AMO** | In Review | [`gogems-main@gogems.app`](https://addons.mozilla.org/firefox/addon/gogems-bookmark-sync/) | [`gogems-newtab@gogems.app`](https://addons.mozilla.org/firefox/addon/gogems-new-tab/) |

## Note on `OFFLINE_CHROMIUM_KEYS`

`scripts/build-manifests.mjs` contains two **public** RSA-2048 keys (`OFFLINE_CHROMIUM_KEYS`) solely to give unpacked offline Chromium builds deterministic extension IDs (`fdggeipfnhjjnalpmpfjfnejojjfjckn` and `lifnoadecklgbonpmmonmofdnemofjlj`). No private key exists in this repository, and `scripts/package-stores.mjs` automatically strips the `key` field when creating Chrome Web Store and Microsoft Edge Add-ons archives.

## Reproducible Verification

From the repository root, run:

```bash
node audit/check-privacy-invariants.mjs
node audit/verify-extension.mjs --verify path/to/EXTENSION_FILES_SHA256.txt
```
