#!/usr/bin/env node
/**
 * Deterministic File-Level Extension Build Verifier
 *
 * Zip archives include per-file timestamps (mtime), so two byte-identical extension builds
 * created at different times can produce different outer .zip hashes.
 * This script computes and verifies deterministic SHA-256 digests for EVERY extracted file
 * inside each of the 6 store extension packages.
 *
 * Usage:
 *   # Generate deterministic per-file manifest from extensions/release/*.zip
 *   node audit/verify-extension.mjs --generate [releaseDir] [outFile]
 *
 *   # Verify local extensions/release/*.zip against a published EXTENSION_FILES_SHA256.txt
 *   node audit/verify-extension.mjs --verify <EXTENSION_FILES_SHA256.txt> [releaseDir]
 *
 *   # Directly compare two extension archives (.zip / .xpi) file-by-file
 *   node audit/verify-extension.mjs --compare <archiveA> <archiveB>
 */
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const DEFAULT_RELEASE_DIR = path.join(REPO_ROOT, 'extensions', 'release');

function hashArchiveFiles(zipPath) {
  if (!fs.existsSync(zipPath)) {
    throw new Error(`Archive not found: ${zipPath}`);
  }
  const listing = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  const entries = listing
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.endsWith('/'))
    .sort();

  const map = new Map();
  for (const entry of entries) {
    const buf = execFileSync('unzip', ['-p', zipPath, entry], { maxBuffer: 64 * 1024 * 1024 });
    const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
    map.set(entry, sha256);
  }
  return map;
}

function generateManifest(releaseDir, outFile) {
  if (!fs.existsSync(releaseDir)) {
    throw new Error(`Release directory not found: ${releaseDir} (run \`cd extensions && npm run package:stores\` first)`);
  }
  const zips = fs
    .readdirSync(releaseDir)
    .filter((name) => /^gogems-(main|newtab)-(chrome|edge|firefox)-v.+\.zip$/.test(name))
    .sort();

  if (zips.length === 0) {
    throw new Error(`No .zip archives found in ${releaseDir}`);
  }

  const lines = [
    '# Deterministic file-level SHA-256 manifest for Gogems browser extension store packages',
    '# Format: <sha256>  <archive-filename>::<internal-file-path>',
  ];

  for (const zipName of zips) {
    const fileMap = hashArchiveFiles(path.join(releaseDir, zipName));
    for (const [entry, digest] of fileMap.entries()) {
      lines.push(`${digest}  ${zipName}::${entry}`);
    }
  }

  const output = lines.join('\n') + '\n';
  if (outFile) {
    fs.writeFileSync(outFile, output, 'utf8');
    console.log(`✅ Wrote deterministic file-level manifest (${lines.length - 2} entries across ${zips.length} archives) -> ${outFile}`);
  } else {
    process.stdout.write(output);
  }
}

function verifyAgainstManifest(manifestPath, releaseDir) {
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Manifest file not found: ${manifestPath}`);
  }

  const expectedByArchive = new Map();
  const rawLines = fs.readFileSync(manifestPath, 'utf8').split(/\r?\n/);
  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([0-9a-f]{64})\s+([^:]+)::(.+)$/);
    if (!match) {
      throw new Error(`Malformed manifest line: ${line}`);
    }
    const [, sha256, zipName, entry] = match;
    if (!expectedByArchive.has(zipName)) expectedByArchive.set(zipName, new Map());
    expectedByArchive.get(zipName).set(entry, sha256);
  }

  if (expectedByArchive.size === 0) {
    throw new Error(`Manifest contains zero entries: ${manifestPath}`);
  }

  let mismatches = 0;
  let totalFiles = 0;

  for (const [zipName, expectedMap] of expectedByArchive.entries()) {
    const zipPath = path.join(releaseDir, zipName);
    const actualMap = hashArchiveFiles(zipPath);

    for (const [entry, expectedHash] of expectedMap.entries()) {
      totalFiles += 1;
      const actualHash = actualMap.get(entry);
      if (!actualHash) {
        console.error(`❌ MISSING  ${zipName}::${entry}`);
        mismatches += 1;
      } else if (actualHash !== expectedHash) {
        console.error(`❌ MISMATCH ${zipName}::${entry}\n   expected: ${expectedHash}\n   actual:   ${actualHash}`);
        mismatches += 1;
      }
    }

    for (const entry of actualMap.keys()) {
      if (!expectedMap.has(entry)) {
        console.error(`❌ UNEXPECTED EXTRA FILE ${zipName}::${entry}`);
        mismatches += 1;
      }
    }
  }

  if (mismatches > 0) {
    console.error(`\nVerification FAILED with ${mismatches} discrepancy(ies).`);
    process.exit(1);
  }

  console.log(`✅ Verified ${totalFiles} files across ${expectedByArchive.size} extension archives: 100% byte-for-byte match.`);
}

function compareArchives(zipA, zipB) {
  const mapA = hashArchiveFiles(zipA);
  const mapB = hashArchiveFiles(zipB);
  const allKeys = new Set([...mapA.keys(), ...mapB.keys()]);

  let diffs = 0;
  for (const key of [...allKeys].sort()) {
    const hashA = mapA.get(key);
    const hashB = mapB.get(key);
    if (!hashA) {
      console.error(`❌ Only in B: ${key}`);
      diffs += 1;
    } else if (!hashB) {
      console.error(`❌ Only in A: ${key}`);
      diffs += 1;
    } else if (hashA !== hashB) {
      console.error(`❌ Differs: ${key}\n   A: ${hashA}\n   B: ${hashB}`);
      diffs += 1;
    }
  }

  if (diffs > 0) {
    console.error(`\nComparison FAILED with ${diffs} difference(s).`);
    process.exit(1);
  }
  console.log(`✅ Archives match 100% byte-for-byte across all ${allKeys.size} internal files.`);
}

const [, , mode, arg1, arg2] = process.argv;
try {
  if (mode === '--generate') {
    generateManifest(arg1 || DEFAULT_RELEASE_DIR, arg2 || null);
  } else if (mode === '--verify' && arg1) {
    verifyAgainstManifest(arg1, arg2 || DEFAULT_RELEASE_DIR);
  } else if (mode === '--compare' && arg1 && arg2) {
    compareArchives(arg1, arg2);
  } else {
    console.error(
      'Usage:\n' +
        '  node audit/verify-extension.mjs --generate [releaseDir] [outFile]\n' +
        '  node audit/verify-extension.mjs --verify <EXTENSION_FILES_SHA256.txt> [releaseDir]\n' +
        '  node audit/verify-extension.mjs --compare <archiveA> <archiveB>'
    );
    process.exit(2);
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
