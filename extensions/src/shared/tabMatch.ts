/**
 * FR-14 v0.7.8 两档 URL 自动匹配与普通窗口标签页查重（纯函数，可在浏览器扩展与 Node 单元测试共用）
 *
 * - 先比较规范化后的完整 URL（精确匹配最高优先级：rank 0/1）
 * - 无完全匹配时，仅当目标为根入口网址（`origin` 模式）才回退同站匹配（rank 2 精确 host / rank 3 忽略前导 www.），绝不跨业务子域
 * - 具体内页网址（`exact` 模式）绝不回退到同站其他内页；严格保留 #/ 与 #! SPA 路由，兼容普通页内锚点
 * - 多标签页优先级：匹配精度 > 当前焦点窗口 > 已固定 pinned > 最近访问 lastAccessed
 * - 严格过滤无痕窗口 (incognito === true)，兼容加载中 pendingUrl 防连击
 */

export type TabMatchMode = 'origin' | 'exact';

export interface MinimalTab {
  id?: number;
  windowId?: number;
  url?: string;
  pendingUrl?: string;
  incognito?: boolean;
  pinned?: boolean;
  active?: boolean;
  lastAccessed?: number;
}

const TRACKING_EXACT = new Set(['gclid', 'fbclid', 'msclkid', 'spm']);

function isTrackingParam(key: string): boolean {
  const k = key.toLowerCase();
  return k.startsWith('utm_') || TRACKING_EXACT.has(k);
}

// FR-10 preserves the scheme and every fragment, including ordinary anchors.
export function bookmarkUrlKey(raw: string): string {
  try {
    const url = new URL(raw.trim());
    const normalized = parseHttpUrl(raw);
    if (normalized) {
      url.pathname = normalized.path;
      url.search = normalized.query;
    }
    return url.href;
  } catch {
    return raw.trim().toLowerCase();
  }
}

interface ParsedUrl {
  host: string;
  bareHost: string;
  port: string;
  path: string;
  query: string;
  hash: string;
  isSpaHash: boolean;
}

function parseHttpUrl(raw: string): ParsedUrl | null {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return null;
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    return null;
  }
  const scheme = u.protocol.toLowerCase();
  if (scheme !== 'http:' && scheme !== 'https:') return null;

  const host = u.hostname.toLowerCase();
  const bareHost = host.startsWith('www.') ? host.slice(4) : host;
  let port = u.port;
  if ((scheme === 'http:' && port === '80') || (scheme === 'https:' && port === '443')) {
    port = '';
  }

  let path = u.pathname || '/';
  if (path.length > 1 && path.endsWith('/')) {
    path = path.replace(/\/+$/, '') || '/';
  }

  const pairs: Array<[string, string]> = [];
  u.searchParams.forEach((v, k) => {
    if (!isTrackingParam(k)) {
      pairs.push([k, v]);
    }
  });
  pairs.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) : a[0] < b[0] ? -1 : 1));
  const sp = new URLSearchParams();
  for (const [k, v] of pairs) {
    sp.append(k, v);
  }
  const query = sp.toString();

  const hash = u.hash.startsWith('#') ? u.hash.slice(1) : u.hash;
  const isSpaHash = hash.startsWith('/') || hash.startsWith('!');

  return { host, bareHost, port, path, query, hash, isSpaHash };
}

/** 按 FR-14 自动判定目标网址采用 `origin` 还是 `exact` 匹配模式 */
export function classifyMatchMode(rawUrl: string): TabMatchMode {
  const parsed = parseHttpUrl(rawUrl);
  if (!parsed) return 'exact';
  if (parsed.path !== '/') return 'exact';
  if (parsed.query !== '') return 'exact';
  if (parsed.isSpaHash) return 'exact';
  return 'origin';
}

/**
 * 比较目标网址与浏览器标签页网址是否命中。
 * 返回匹配等级（越小越优先）：
 * - `0`：规范化完整 URL 完全匹配
 * - `1`：规范化完整 URL 匹配（普通页内锚点差异，或根入口仅差 www.）
 * - `2`：仅根入口回退同站精确 host 匹配
 * - `3`：仅根入口回退同站忽略 www. 匹配
 * - `null`：不匹配
 */
export function matchTabUrl(
  targetUrl: string,
  candidateUrl: string,
  mode?: TabMatchMode
): number | null {
  const t = parseHttpUrl(targetUrl);
  const c = parseHttpUrl(candidateUrl);
  if (!t || !c) {
    if ((mode ?? 'exact') === 'exact') {
      const ta = (targetUrl ?? '').trim().toLowerCase();
      const ca = (candidateUrl ?? '').trim().toLowerCase();
      return ta && ta === ca ? 0 : null;
    }
    return null;
  }

  const effectiveMode = mode ?? classifyMatchMode(targetUrl);

  // 1. 先比较规范化后的完整 URL（无论 origin 还是 exact 模式，完全匹配始终最高优先级）
  if (t.port === c.port && t.path === c.path && t.query === c.query) {
    if (t.host === c.host) {
      if (t.isSpaHash || c.isSpaHash) {
        if (t.hash === c.hash) return 0;
      } else {
        if (t.hash === '') return c.hash === '' ? 0 : 1;
        return t.hash === c.hash ? 0 : 1;
      }
    } else if (effectiveMode === 'origin' && t.bareHost === c.bareHost && !t.isSpaHash && !c.isSpaHash) {
      return 1;
    }
  }

  // 2. 无完全匹配时，仅根入口（origin 模式）才允许回退同站匹配
  if (effectiveMode === 'origin') {
    if (t.port !== c.port) return null;
    if (t.host === c.host) return 2;
    if (t.bareHost === c.bareHost) return 3;
    return null;
  }

  return null;
}

/** 从普通窗口标签页列表中选出最佳匹配标签页（严格过滤无痕窗口、兼容 pendingUrl） */
export function findBestMatchingTab<T extends MinimalTab>(
  tabs: T[],
  focusedWindowId: number | null | undefined,
  targetUrl: string,
  mode?: TabMatchMode
): T | null {
  const effectiveMode = mode ?? classifyMatchMode(targetUrl);
  let best: { tab: T; rank: number; inFocused: number; pinned: number; lastAccessed: number } | null =
    null;

  for (const tab of tabs) {
    if (tab.incognito === true) continue;
    if (typeof tab.id !== 'number') continue;

    let rank: number | null = null;
    if (tab.url) {
      rank = matchTabUrl(targetUrl, tab.url, effectiveMode);
    }
    if (tab.pendingUrl) {
      const pendingRank = matchTabUrl(targetUrl, tab.pendingUrl, effectiveMode);
      if (pendingRank !== null && (rank === null || pendingRank < rank)) {
        rank = pendingRank;
      }
    }
    if (rank === null) continue;

    const inFocused = focusedWindowId != null && tab.windowId === focusedWindowId ? 1 : 0;
    const pinned = tab.pinned ? 1 : 0;
    const lastAccessed = typeof tab.lastAccessed === 'number' ? tab.lastAccessed : 0;

    if (
      !best ||
      rank < best.rank ||
      (rank === best.rank && inFocused > best.inFocused) ||
      (rank === best.rank && inFocused === best.inFocused && pinned > best.pinned) ||
      (rank === best.rank &&
        inFocused === best.inFocused &&
        pinned === best.pinned &&
        lastAccessed > best.lastAccessed)
    ) {
      best = { tab, rank, inFocused, pinned, lastAccessed };
    }
  }

  return best?.tab ?? null;
}

const BLANK_NEWTAB_URLS = new Set([
  '',
  'about:blank',
  'about:newtab',
  'chrome://newtab',
  'chrome://newtab/',
  'edge://newtab',
  'edge://newtab/',
  'chrome://startpage',
  'chrome://startpage/',
  'opera://startpage',
  'opera://startpage/',
  'brave://newtab',
  'brave://newtab/',
  'vivaldi://newtab',
  'vivaldi://newtab/',
  'quark://newtab',
  'quark://newtab/',
]);

/** FR-23：判断当前活动标签页是否是浏览器空白新标签页（未命中已有标签页时可原位打开） */
export function isBlankNewTabUrl(url?: string | null): boolean {
  const normalized = (url ?? '').trim().toLowerCase();
  return BLANK_NEWTAB_URLS.has(normalized);
}
