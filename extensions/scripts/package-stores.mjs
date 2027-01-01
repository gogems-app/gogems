/**
 * M4-4 扩展商店 6 包发布打包与合规自检脚本：
 * - 自动校验 4 份构建产物的 manifest 权限边界（主扩展 tabs/topSites 仅在 optional_permissions；新标签页绝不申请 tabs/bookmarks/topSites；Firefox 固定 gecko.id 且无 CSP 弱化）
 * - 生成 6 份可直接上传至 Chrome Web Store / Microsoft Edge Add-ons / Firefox AMO 的 .zip 包与 SHA256SUMS.txt
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { manifestVersion } from './manifest-version.mjs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EXT_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(EXT_ROOT, 'dist');
const RELEASE_DIR = path.join(EXT_ROOT, 'release');

function readManifest(dirName) {
  const p = path.join(DIST_DIR, dirName, 'manifest.json');
  assert.ok(fs.existsSync(p), `缺少构建产物清单：${p}（请先执行 npm run build）`);
  return JSON.parse(fs.readFileSync(p, 'utf-8'));
}

const REQUIRED_LOCALES = ['en', 'zh_CN', 'zh_TW', 'ja', 'ko', 'de', 'fr', 'es', 'pt_BR', 'pt_PT'];

function validateLocales(dirName) {
  for (const loc of REQUIRED_LOCALES) {
    const p = path.join(DIST_DIR, dirName, '_locales', loc, 'messages.json');
    assert.ok(fs.existsSync(p), `${dirName}: 缺少 _locales/${loc}/messages.json`);
    const data = JSON.parse(fs.readFileSync(p, 'utf-8'));
    assert.ok(data?.extName?.message, `${dirName} (${loc}): 缺少 extName`);
    assert.ok(data?.extDescription?.message, `${dirName} (${loc}): 缺少 extDescription`);
  }
}

function validateManifests() {
  const mainChrome = readManifest('chrome');
  const mainFirefox = readManifest('firefox');
  const ntChrome = readManifest('chrome-newtab');
  const ntFirefox = readManifest('firefox-newtab');
  const version = mainChrome.version;
  const metadata = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, 'package-lock.json'), 'utf8'));
  assert.equal(version, manifestVersion(metadata), '扩展清单版本与当前构建不一致');
  for (const expected of [lock.version, lock.packages[''].version]) {
    assert.equal(metadata.version, expected, '扩展清单、package.json 和锁文件的版本必须一致');
  }
  assert.match(version, /^\d+(\.\d+){2,3}$/, '扩展清单缺少有效版本号');
  for (const manifest of [mainFirefox, ntChrome, ntFirefox]) {
    assert.equal(manifest.version, version, '四份扩展清单应使用同一个发行版本');
  }

  for (const dirName of ['chrome', 'firefox', 'chrome-newtab', 'firefox-newtab']) {
    validateLocales(dirName);
  }

  // 主扩展合规校验
  for (const [name, m] of [
    ['chrome-main', mainChrome],
    ['firefox-main', mainFirefox],
  ]) {
    assert.equal(m.manifest_version, 3, `${name}: 必须 MV3`);
    assert.equal(m.default_locale, 'en', `${name}: 必须声明 default_locale = en`);
    assert.equal(m.name, '__MSG_extName__', `${name}: name 必须使用 __MSG_extName__`);
    assert.equal(m.description, '__MSG_extDescription__', `${name}: description 必须使用 __MSG_extDescription__`);
    assert.ok(m.icons && m.icons['16'] && m.icons['48'] && m.icons['128'], `${name}: 必须声明 16/48/128 扩展图标`);
    assert.ok(!m.permissions.includes('tabs'), `${name}: tabs 严禁放在 permissions`);
    assert.ok(!m.permissions.includes('topSites'), `${name}: topSites 严禁放在 permissions`);
    assert.ok(m.optional_permissions.includes('tabs'), `${name}: tabs 必须在 optional_permissions`);
    assert.ok(m.optional_permissions.includes('topSites'), `${name}: topSites 必须在 optional_permissions`);
    assert.equal(m.content_security_policy, undefined, `${name}: 不得修改默认 CSP`);
  }
  assert.equal(mainFirefox.browser_specific_settings?.gecko?.id, 'gogems-main@gogems.app');
  assert.ok(mainFirefox.permissions.includes('nativeMessaging'));

  // 独立新标签页扩展极简权限校验
  for (const [name, m] of [
    ['chrome-newtab', ntChrome],
    ['firefox-newtab', ntFirefox],
  ]) {
    assert.equal(m.manifest_version, 3, `${name}: 必须 MV3`);
    assert.equal(m.default_locale, 'en', `${name}: 必须声明 default_locale = en`);
    assert.equal(m.name, '__MSG_extName__', `${name}: name 必须使用 __MSG_extName__`);
    assert.equal(m.description, '__MSG_extDescription__', `${name}: description 必须使用 __MSG_extDescription__`);
    assert.ok(m.icons && m.icons['16'] && m.icons['48'] && m.icons['128'], `${name}: 必须声明 16/48/128 扩展图标`);
    assert.equal(m.chrome_url_overrides?.newtab, 'newtab.html');
    assert.ok(!m.permissions.includes('tabs'), `${name}: 新标签页严禁申请 tabs`);
    assert.ok(!m.permissions.includes('bookmarks'), `${name}: 新标签页严禁申请 bookmarks`);
    assert.ok(!m.permissions.includes('topSites'), `${name}: 新标签页严禁申请 topSites`);
    assert.equal(m.content_security_policy, undefined, `${name}: 不得修改默认 CSP`);
  }
  assert.equal(ntFirefox.browser_specific_settings?.gecko?.id, 'gogems-newtab@gogems.app');
  assert.ok(ntFirefox.permissions.includes('nativeMessaging'));
  return version;
}

function zipDir(srcDir, outZip, stripKey = false) {
  if (fs.existsSync(outZip)) fs.unlinkSync(outZip);
  if (!stripKey) {
    execFileSync('zip', ['-r', '-q', '-X', outZip, '.'], { cwd: srcDir });
  } else {
    // Chrome Web Store 与 Edge Add-ons 提审包不得包含 manifest.key，打包时从临时副本剥离
    const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gogems-store-zip-'));
    try {
      fs.cpSync(srcDir, stageDir, { recursive: true });
      const manifestPath = path.join(stageDir, 'manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
      delete manifest.key;
      assert.equal(manifest.key, undefined, `${outZip}: 商店提审包不得保留 manifest.key`);
      fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf-8');
      execFileSync('zip', ['-r', '-q', '-X', outZip, '.'], { cwd: stageDir });
    } finally {
      fs.rmSync(stageDir, { recursive: true, force: true });
    }
  }
  const buf = fs.readFileSync(outZip);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return { size: buf.length, sha256 };
}

function main() {
  const version = validateManifests();
  fs.mkdirSync(RELEASE_DIR, { recursive: true });
  // 打包前清理历史旧版本 zip（保留 archive/ 与 store-assets/ 目录），避免多版本混杂污染清单
  for (const entry of fs.readdirSync(RELEASE_DIR, { withFileTypes: true })) {
    if (entry.isFile() && /^gogems-(main|newtab)-(chrome|edge|firefox)-v.+\.zip$/.test(entry.name)) {
      fs.unlinkSync(path.join(RELEASE_DIR, entry.name));
    }
  }

  const targets = [
    { src: 'chrome', out: `gogems-main-chrome-v${version}.zip`, store: 'Chrome Web Store', stripKey: true },
    { src: 'chrome', out: `gogems-main-edge-v${version}.zip`, store: 'Microsoft Edge Add-ons', stripKey: true },
    { src: 'firefox', out: `gogems-main-firefox-v${version}.zip`, store: 'Firefox AMO', stripKey: false },
    { src: 'chrome-newtab', out: `gogems-newtab-chrome-v${version}.zip`, store: 'Chrome Web Store', stripKey: true },
    { src: 'chrome-newtab', out: `gogems-newtab-edge-v${version}.zip`, store: 'Microsoft Edge Add-ons', stripKey: true },
    { src: 'firefox-newtab', out: `gogems-newtab-firefox-v${version}.zip`, store: 'Firefox AMO', stripKey: false },
  ];

  const checksumLines = [];
  for (const t of targets) {
    const outPath = path.join(RELEASE_DIR, t.out);
    const { size, sha256 } = zipDir(path.join(DIST_DIR, t.src), outPath, t.stripKey);
    checksumLines.push(`${sha256}  ${t.out}`);
    console.log(`✅ [${t.store}] ${t.out} (${(size / 1024).toFixed(1)} KB)`);
  }

  fs.writeFileSync(path.join(RELEASE_DIR, 'SHA256SUMS.txt'), checksumLines.join('\n') + '\n', 'utf-8');
  console.log(`\n📦 共生成 6 份商店提审包 -> ${RELEASE_DIR}`);
}

main();
