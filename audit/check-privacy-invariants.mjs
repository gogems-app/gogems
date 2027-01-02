#!/usr/bin/env node
/**
 * Automated Privacy & Security Invariant Checker for Gogems Open-Audit Repository.
 *
 * Verifies:
 *  1. extensions/src/ makes zero fetch(), XMLHttpRequest, sendBeacon(), or EventSource calls.
 *  2. All WebSocket URLs in extensions/src/ target loopback ws://127.0.0.1: exclusively.
 *  3. Any literal http:// or https:// URLs in extensions/src/ are limited to audited allowlisted patterns
 *     (scheme checks, fallback Google search on explicit user submit, or favicon origin construction).
 *  4. Built manifests (if extensions/dist/ exists) enforce MV3, optional tabs/topSites, zero host_permissions,
 *     and untouched default CSP.
 *  5. bridge/ (if present) has zero external Cargo dependencies and zero TCP/UDP/HTTP network code.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const EXT_SRC_DIR = path.join(REPO_ROOT, 'extensions', 'src');
const EXT_DIST_DIR = path.join(REPO_ROOT, 'extensions', 'dist');
const BRIDGE_DIR = path.join(REPO_ROOT, 'bridge');

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (entry.isFile()) {
      results.push(full);
    }
  }
  return results;
}

function checkExtensionSource() {
  assert.ok(fs.existsSync(EXT_SRC_DIR), `Missing extension source directory: ${EXT_SRC_DIR}`);
  const files = walkFiles(EXT_SRC_DIR).filter((f) => /\.(ts|tsx|js|mjs|vue)$/.test(f));
  assert.ok(files.length > 0, 'No extension source files found');

  const forbiddenApis = [
    { name: 'fetch()', regex: /\bfetch\s*\(/ },
    { name: 'XMLHttpRequest', regex: /\bXMLHttpRequest\b/ },
    { name: 'navigator.sendBeacon', regex: /\bsendBeacon\s*\(/ },
    { name: 'EventSource', regex: /\bEventSource\b/ },
    { name: 'eval()', regex: /\beval\s*\(/ },
    { name: 'new Function()', regex: /\bnew\s+Function\s*\(/ },
  ];

  const allowedUrlPatterns = [
    /^https:\/\/www\.google\.com\/search\?q=/,
    /^ws:\/\/127\.0\.0\.1:/,
  ];

  for (const file of files) {
    const rel = path.relative(REPO_ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    const lines = text.split(/\r?\n/);

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      for (const rule of forbiddenApis) {
        assert.ok(
          !rule.regex.test(line),
          `[PRIVACY VIOLATION] Forbidden API ${rule.name} found at ${rel}:${lineNo}: ${line.trim()}`
        );
      }

      // Check WebSocket instantiation only targets 127.0.0.1
      const wsMatch = line.match(/new\s+WebSocket\s*\(([^)]+)\)/);
      if (wsMatch) {
        assert.ok(
          wsMatch[1].includes('ws://127.0.0.1:'),
          `[PRIVACY VIOLATION] Non-loopback WebSocket at ${rel}:${lineNo}: ${line.trim()}`
        );
      }

      // Check literal URLs with hostnames
      const urlMatches = line.match(/(?:https?|wss?):\/\/[A-Za-z0-9._:-]+[^\s'"`)]*/g) || [];
      for (const rawUrl of urlMatches) {
        // Ignore pure template prefix like `https://${s}` or scheme checks `'http://'`
        if (rawUrl === 'http://' || rawUrl === 'https://' || /^https?:\/\/\$\{/.test(rawUrl)) {
          continue;
        }
        const allowed = allowedUrlPatterns.some((p) => p.test(rawUrl));
        assert.ok(
          allowed,
          `[PRIVACY VIOLATION] Unaudited external URL "${rawUrl}" found at ${rel}:${lineNo}`
        );
      }
    });
  }

  console.log(`✅ Checked ${files.length} extension source files: 0 telemetry/HTTP APIs, loopback-only WebSocket.`);
}

function checkBuiltManifests() {
  const targets = [
    { dir: 'chrome', role: 'main', browser: 'chrome' },
    { dir: 'firefox', role: 'main', browser: 'firefox' },
    { dir: 'chrome-newtab', role: 'newtab', browser: 'chrome' },
    { dir: 'firefox-newtab', role: 'newtab', browser: 'firefox' },
  ];

  let checked = 0;
  for (const t of targets) {
    const manifestPath = path.join(EXT_DIST_DIR, t.dir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) continue;
    checked += 1;

    const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert.equal(m.manifest_version, 3, `${t.dir}: must be Manifest V3`);
    assert.equal(m.host_permissions, undefined, `${t.dir}: must not declare host_permissions`);
    assert.equal(m.optional_host_permissions, undefined, `${t.dir}: must not declare optional_host_permissions`);
    assert.equal(m.content_security_policy, undefined, `${t.dir}: must not weaken default CSP`);
    assert.equal(m.externally_connectable, undefined, `${t.dir}: must not allow web page externally_connectable`);

    const perms = m.permissions || [];
    const optPerms = m.optional_permissions || [];
    assert.ok(!perms.includes('<all_urls>'), `${t.dir}: must never request <all_urls>`);
    assert.ok(!perms.includes('history'), `${t.dir}: must never request history`);
    assert.ok(!perms.includes('cookies'), `${t.dir}: must never request cookies`);
    assert.ok(!perms.includes('webRequest'), `${t.dir}: must never request webRequest`);
    assert.ok(!perms.includes('tabs'), `${t.dir}: tabs must never be a required permission`);
    assert.ok(!perms.includes('topSites'), `${t.dir}: topSites must never be a required permission`);

    if (t.role === 'main') {
      assert.ok(optPerms.includes('tabs'), `${t.dir}: tabs must be optional`);
      assert.ok(optPerms.includes('topSites'), `${t.dir}: topSites must be optional`);
    } else {
      assert.ok(!perms.includes('bookmarks'), `${t.dir}: newtab must not request bookmarks`);
      assert.ok(!optPerms.includes('tabs'), `${t.dir}: newtab must not request tabs`);
      assert.ok(!optPerms.includes('topSites'), `${t.dir}: newtab must not request topSites`);
    }

    if (t.browser === 'firefox') {
      assert.ok(perms.includes('nativeMessaging'), `${t.dir}: firefox requires nativeMessaging`);
      assert.equal(m.key, undefined, `${t.dir}: firefox manifest must not include chrome key`);
      assert.deepEqual(
        m.browser_specific_settings?.gecko?.data_collection_permissions?.required,
        ['none'],
        `${t.dir}: firefox manifest must declare data_collection_permissions.required = ["none"]`
      );
    }
  }

  if (checked === 0) {
    console.log('ℹ️  Skipped built manifest checks (run `cd extensions && npm run build` first to include them).');
  } else {
    assert.equal(checked, 4, `Expected 4 built manifests, found ${checked}`);
    console.log(`✅ Verified all 4 built MV3 manifests: minimal permissions, 0 host_permissions, default CSP intact.`);
  }
}

function checkNativeBridge() {
  const cargoTomlPath = path.join(BRIDGE_DIR, 'Cargo.toml');
  const mainRsPath = path.join(BRIDGE_DIR, 'src', 'main.rs');
  if (!fs.existsSync(cargoTomlPath) || !fs.existsSync(mainRsPath)) {
    console.log('ℹ️  Skipped bridge check (bridge/ directory not present).');
    return;
  }

  const cargoToml = fs.readFileSync(cargoTomlPath, 'utf8');
  const depSection = cargoToml.split('[dependencies]')[1] ?? '';
  const depLines = depSection
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('#') && !l.startsWith('['));
  assert.equal(
    depLines.length,
    0,
    `[PRIVACY VIOLATION] bridge/Cargo.toml must have zero external dependencies, found: ${depLines.join(', ')}`
  );

  const mainRs = fs.readFileSync(mainRsPath, 'utf8');
  const forbiddenBridgeTokens = [
    'TcpStream',
    'TcpListener',
    'UdpSocket',
    'http://',
    'https://',
    'reqwest',
    'hyper',
    'std::fs::write',
    'OpenOptions',
  ];
  for (const token of forbiddenBridgeTokens) {
    assert.ok(
      !mainRs.includes(token),
      `[PRIVACY VIOLATION] bridge/src/main.rs must not contain "${token}"`
    );
  }
  assert.ok(
    mainRs.includes('UnixStream::connect'),
    'bridge/src/main.rs expected to connect exclusively via local UnixStream'
  );

  const lines = mainRs.replace(/\r?\n$/, '').split(/\r?\n/);
  const lineCount = lines.length;
  const nonEmptyCount = lines.filter((l) => l.trim().length > 0).length;
  console.log(`✅ Verified bridge/src/main.rs (${lineCount} lines, ${nonEmptyCount} non-empty): 0 external crates, 0 network sockets, UnixStream-only relay.`);
}

checkExtensionSource();
checkBuiltManifests();
checkNativeBridge();
console.log('\n🎉 All Gogems privacy & permission invariants passed.');
