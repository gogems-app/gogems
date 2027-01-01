import type { RootKey, WireTreeNode } from './protocol';

declare const __GOGEMS_TARGET__: 'chrome' | 'firefox';

export const TARGET_BROWSER: 'chrome' | 'firefox' =
  typeof __GOGEMS_TARGET__ !== 'undefined' ? __GOGEMS_TARGET__ : 'chrome';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const extApi: any = (globalThis as any).browser ?? (globalThis as any).chrome;

/**
 * 浏览器扩展原生支持无额外权限自卸载（Chrome / Edge / Firefox 均豁免 management 权限）。
 */
export function canUninstallSelf(): boolean {
  return typeof extApi?.management?.uninstallSelf === 'function';
}

export async function uninstallSelfExtension(): Promise<boolean> {
  if (!canUninstallSelf()) return false;
  try {
    const maybePromise = extApi.management.uninstallSelf({ showConfirmDialog: true });
    if (maybePromise && typeof maybePromise.then === 'function') {
      await maybePromise;
    }
    return true;
  } catch {
    return false;
  }
}

export interface BrowserIdentity {
  browserKind: string;
  browserName: string;
  browserVersion: string;
}

export function detectBrowserIdentity(): BrowserIdentity {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const brands: Array<{ brand: string; version: string }> = (navigator as any)?.userAgentData?.brands ?? [];
  const brandStr = brands.map((b) => b.brand).join(' ');

  if (TARGET_BROWSER === 'firefox' || /Firefox\//i.test(ua)) {
    const ver = ua.match(/Firefox\/([\d.]+)/i)?.[1] ?? 'unknown';
    if (/Zen\//i.test(ua)) {
      return { browserKind: 'zen', browserName: 'Zen', browserVersion: ver };
    }
    return { browserKind: 'firefox', browserName: 'Firefox', browserVersion: ver };
  }
  const chromeVer = ua.match(/Chrome\/([\d.]+)/i)?.[1] ?? 'unknown';
  if (/Edg\//i.test(ua) || /Microsoft Edge/i.test(brandStr)) {
    return {
      browserKind: 'edge',
      browserName: 'Edge',
      browserVersion: ua.match(/Edg\/([\d.]+)/i)?.[1] ?? chromeVer,
    };
  }
  if (/Quark(?:PC)?\//i.test(ua) || /Quark/i.test(brandStr)) {
    return {
      browserKind: 'quark',
      browserName: '夸克',
      browserVersion: ua.match(/Quark(?:PC)?\/([\d.]+)/i)?.[1] ?? chromeVer,
    };
  }
  if (/Tabbit/i.test(ua) || /Tabbit/i.test(brandStr)) {
    return { browserKind: 'tabbit', browserName: 'Tabbit', browserVersion: chromeVer };
  }
  if (/Ego/i.test(ua) || /Ego/i.test(brandStr)) {
    return { browserKind: 'ego_lite', browserName: 'Ego Lite', browserVersion: chromeVer };
  }
  if (/Dia\//i.test(ua) || /\bDia\b/i.test(brandStr)) {
    return { browserKind: 'dia', browserName: 'Dia', browserVersion: chromeVer };
  }
  if (/Comet/i.test(ua) || /Comet/i.test(brandStr)) {
    return { browserKind: 'comet', browserName: 'Comet', browserVersion: chromeVer };
  }
  if (/Atlas/i.test(ua) || /Atlas/i.test(brandStr)) {
    return { browserKind: 'atlas', browserName: 'ChatGPT Atlas', browserVersion: chromeVer };
  }
  if (/Brave/i.test(brandStr) || (typeof navigator !== 'undefined' && 'brave' in navigator)) {
    return { browserKind: 'brave', browserName: 'Brave', browserVersion: chromeVer };
  }
  if (/Vivaldi\//i.test(ua) || /Vivaldi/i.test(brandStr)) {
    return {
      browserKind: 'vivaldi',
      browserName: 'Vivaldi',
      browserVersion: ua.match(/Vivaldi\/([\d.]+)/i)?.[1] ?? chromeVer,
    };
  }
  if (/OPR\//i.test(ua) || /Opera/i.test(brandStr)) {
    return {
      browserKind: 'opera',
      browserName: 'Opera',
      browserVersion: ua.match(/OPR\/([\d.]+)/i)?.[1] ?? chromeVer,
    };
  }
  // A generic Chromium UA also appears in forks. The desktop can still
  // identify Google Chrome by its local process when brands are absent.
  if (/Google Chrome/i.test(brandStr)) {
    return { browserKind: 'chrome', browserName: 'Chrome', browserVersion: chromeVer };
  }
  return { browserKind: 'chromium', browserName: 'Chromium', browserVersion: chromeVer };
}

/**
 * 按桌面端核验后的 browser_kind 格式化适合在扩展弹窗/欢迎页展示的浏览器名称，
 * 避免夸克/Tabbit/Comet 等伪装 Chrome UA 的浏览器错误显示为 "Chrome"。
 */
export function formatBrowserDisplayName(
  kind: string | null | undefined,
  fallbackName: string | null | undefined,
  lang?: string
): string {
  const k = (kind ?? '').trim().toLowerCase();
  const isZh = !lang || lang.toLowerCase().startsWith('zh');
  const canonical: Record<string, string> = {
    chrome: 'Chrome',
    edge: 'Edge',
    firefox: 'Firefox',
    zen: 'Zen',
    safari: 'Safari',
    quark: isZh ? '夸克' : 'Quark',
    tabbit: 'Tabbit',
    dia: 'Dia',
    ego_lite: 'Ego Lite',
    comet: 'Comet',
    atlas: 'ChatGPT Atlas',
    brave: 'Brave',
    vivaldi: 'Vivaldi',
    opera: 'Opera',
    chromium: 'Chromium',
  };
  if (k && canonical[k]) {
    return canonical[k];
  }
  const cleaned = (fallbackName ?? '').replace(/\s*新标签页\s*$/u, '').trim();
  return cleaned || 'Chrome';
}

/**
 * 浏览器根目录解析结果（FR-04）：
 * - Chromium 用 folderType + syncing 识别，绝不写死 1/2（M0 V02 实测登录账号后会变 5/6！）
 * - Firefox 用固定 ID：toolbar_____ / unfiled_____ / menu________
 */
export interface RootResolution {
  /** 每个逻辑根目录对应的所有物理根节点 ID（Chrome 登录账号时可能有账号+本地两个） */
  barIds: string[];
  otherIds: string[];
  menuIds: string[];
  /** 优先写入目标根节点（Chrome 优先 syncing === true） */
  preferredBarId: string;
  preferredOtherId: string;
  preferredMenuId: string | null;
  /** 跳过同步的根节点（托管书签、移动设备书签） */
  ignoredRootIds: Set<string>;
  /** Chromium「其他书签 / 书签菜单」虚拟文件夹 ID（如已存在） */
  chromiumMenuFolderId: string | null;
}

const BOOKMARKS_MENU_FOLDER_TITLE = '书签菜单';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function resolveRoots(snapshot?: any[]): Promise<RootResolution> {
  const tree = snapshot ?? await extApi.bookmarks.getTree();
  const topChildren = tree?.[0]?.children ?? [];

  const barIds: string[] = [];
  const otherIds: string[] = [];
  const menuIds: string[] = [];
  const ignoredRootIds = new Set<string>();

  if (TARGET_BROWSER === 'firefox') {
    for (const node of topChildren) {
      if (node.id === 'toolbar_____') barIds.push(node.id);
      else if (node.id === 'unfiled_____') otherIds.push(node.id);
      else if (node.id === 'menu________') menuIds.push(node.id);
      else ignoredRootIds.add(node.id); // mobile______ 等跳过
    }
    return {
      barIds,
      otherIds,
      menuIds,
      preferredBarId: barIds[0] ?? 'toolbar_____',
      preferredOtherId: otherIds[0] ?? 'unfiled_____',
      preferredMenuId: menuIds[0] ?? 'menu________',
      ignoredRootIds,
      chromiumMenuFolderId: null,
    };
  }

  // Chromium 系：按 folderType + syncing 识别
  let preferredBarId: string | null = null;
  let preferredOtherId: string | null = null;
  let hasFolderType = false;

  for (const node of topChildren) {
    if (node.folderType === 'managed' || node.unmodifiable === 'managed') {
      ignoredRootIds.add(node.id);
      continue;
    }
    if (node.folderType === 'mobile') {
      ignoredRootIds.add(node.id);
      continue;
    }
    if (node.folderType === 'bookmarks-bar') {
      hasFolderType = true;
      barIds.push(node.id);
      if (node.syncing === true || !preferredBarId) {
        preferredBarId = node.id;
      }
    } else if (node.folderType === 'other') {
      hasFolderType = true;
      otherIds.push(node.id);
      if (node.syncing === true || !preferredOtherId) {
        preferredOtherId = node.id;
      }
    } else if (node.folderType) {
      ignoredRootIds.add(node.id);
    }
  }

  // 当内核已提供 folderType（Chromium 134+）时，将所有非 bar/other 的专有顶层根目录
  // （如 Opera 的 Speed Dials / Pinboard / 回收站 / 未分类书签 / 其它书签）统一纳入排除集合，
  // 避免读取器遍历专有节点或把回收站移入误当作普通目录移动。
  if (hasFolderType) {
    for (const node of topChildren) {
      if (!barIds.includes(node.id) && !otherIds.includes(node.id)) {
        ignoredRootIds.add(node.id);
      }
    }
  }

  // 兼容老内核（Chrome < 134 无 folderType）：按前两个子节点顺序识别（FR-04 第 1 条）
  if (!hasFolderType && topChildren.length >= 2 &&
      topChildren.every((node: { folderType?: string }) => !node.folderType) &&
      !ignoredRootIds.has(topChildren[0].id) && !ignoredRootIds.has(topChildren[1].id)) {
    barIds.push(topChildren[0].id);
    otherIds.push(topChildren[1].id);
    preferredBarId = topChildren[0].id;
    preferredOtherId = topChildren[1].id;
    for (let i = 2; i < topChildren.length; i++) {
      ignoredRootIds.add(topChildren[i].id);
    }
  }

  // 在 Chromium「其他书签」下查找是否已有「书签菜单」文件夹（FR-04），优先选择 syncing（preferredOtherId）下的目录
  let chromiumMenuFolderId: string | null = null;
  const resolvedPreferredOtherId = preferredOtherId ?? otherIds[0] ?? '2';
  const orderedOtherNodes = [...topChildren]
    .filter((node) => otherIds.includes(node.id))
    .sort((a, b) => (a.id === resolvedPreferredOtherId ? -1 : b.id === resolvedPreferredOtherId ? 1 : 0));
  for (const node of orderedOtherNodes) {
    for (const ch of node.children ?? []) {
      if (!ch.url && ch.title?.trim() === BOOKMARKS_MENU_FOLDER_TITLE) {
        if (!chromiumMenuFolderId) {
          chromiumMenuFolderId = ch.id;
        }
        menuIds.push(ch.id);
        break;
      }
    }
  }

  return {
    barIds,
    otherIds,
    menuIds,
    preferredBarId: preferredBarId ?? barIds[0] ?? '1',
    preferredOtherId: resolvedPreferredOtherId,
    preferredMenuId: chromiumMenuFolderId,
    ignoredRootIds,
    chromiumMenuFolderId,
  };
}

/** 根据浏览器原生节点 ID 推导它所属的逻辑 rootKey 与父节点 ID（若父节点本身是根目录则返回 parentNativeId: null） */
export async function resolveNodeParentContext(
  parentId: string,
  roots: RootResolution
): Promise<{ ignored: boolean; rootKey: RootKey; parentNativeId: string | null }> {
  if (roots.ignoredRootIds.has(parentId)) {
    return { ignored: true, rootKey: 'other', parentNativeId: null };
  }
  if (roots.barIds.includes(parentId)) {
    return { ignored: false, rootKey: 'bar', parentNativeId: null };
  }
  if (roots.menuIds.includes(parentId)) {
    return { ignored: false, rootKey: 'menu', parentNativeId: null };
  }
  if (roots.otherIds.includes(parentId)) {
    return { ignored: false, rootKey: 'other', parentNativeId: null };
  }

  // 向上追溯直到命中根目录
  let cursor: string | undefined = parentId;
  let guard = 0;
  while (cursor && guard < 64) {
    guard++;
    if (roots.ignoredRootIds.has(cursor)) {
      return { ignored: true, rootKey: 'other', parentNativeId: null };
    }
    if (roots.barIds.includes(cursor)) {
      return { ignored: false, rootKey: 'bar', parentNativeId: parentId };
    }
    if (roots.menuIds.includes(cursor)) {
      return { ignored: false, rootKey: 'menu', parentNativeId: parentId };
    }
    if (roots.otherIds.includes(cursor)) {
      return { ignored: false, rootKey: 'other', parentNativeId: parentId };
    }
    try {
      const nodes: Array<{ parentId?: string; unmodifiable?: string }> = await extApi.bookmarks.get(cursor);
      const node = nodes[0];
      if (!node || node.unmodifiable === 'managed') {
        return { ignored: true, rootKey: 'other', parentNativeId: null };
      }
      cursor = node.parentId;
    } catch {
      break;
    }
  }
  // Unknown ancestry after a subtree deletion must never fall through into Other.
  return { ignored: true, rootKey: 'other', parentNativeId: null };
}

// Use the same snapshot for root selection and traversal. Missing roots must
// never be exported as an empty library, even on an already paired profile.
async function readableSnapshot() {
  const tree = await extApi.bookmarks.getTree();
  if (!Array.isArray(tree) || tree.length !== 1 || !Array.isArray(tree[0]?.children)) throw Error('Missing root');
  const roots = await resolveRoots(tree);
  if (!roots.barIds.length || !roots.otherIds.length ||
      (TARGET_BROWSER === 'firefox' && !roots.menuIds.length)) throw Error('Missing bookmark folders');
  const required = new Set([...roots.barIds, ...roots.otherIds, ...roots.menuIds]);
  const ids = new Set<string>();
  const stack = [...tree[0].children];
  while (stack.length) {
    const node = stack.pop();
    if (typeof node?.id !== 'string' || !node.id || ids.has(node.id)) throw Error('Invalid bookmark id');
    ids.add(node.id);
    if (required.has(node.id) && (node.type === 'separator' || node.unmodifiable === 'managed' ||
        node.url != null || node.type === 'bookmark')) throw Error('Invalid root folder');
    if (node.type === 'separator' || node.unmodifiable === 'managed' || roots.ignoredRootIds.has(node.id)) continue;
    if (node.url || node.type === 'bookmark') {
      if (typeof node.url !== 'string' || !node.url || node.children != null) throw Error('Invalid bookmark');
    } else {
      if (!Array.isArray(node.children)) throw Error('Incomplete bookmark folder');
      for (const child of node.children) stack.push(child);
    }
  }
  return { tree, roots };
}

export async function bookmarksReady(): Promise<boolean> {
  try {
    const api = extApi.bookmarks;
    if (!api || ![api.getTree, api.get, api.getChildren, api.create, api.move, api.update,
      api.remove, api.removeTree].every(fn => typeof fn === 'function')) return false;
    if (![api.onCreated, api.onChanged, api.onMoved, api.onRemoved]
      .every(event => typeof event?.addListener === 'function')) return false;
    if (!await extApi.permissions?.contains?.({ permissions: ['bookmarks'] })) return false;
    await readableSnapshot();
    return true;
  } catch { return false; }
}

/** 导出整棵浏览器收藏树为协议 `WireTreeNode[]`（自动跳过托管书签、移动设备书签、Firefox 分隔线） */
export async function exportWireTree(): Promise<WireTreeNode[]> {
  const { tree, roots } = await readableSnapshot();
  const out: WireTreeNode[] = [];
  // Chrome 登录账号后同一逻辑根（bar/other/menu）可能有 syncing + local 两个物理根，共享连续 logicalIdx 避免下标冲突
  const rootLogicalIdx: Record<RootKey, number> = { bar: 0, other: 0, menu: 0 };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function walkChildren(children: any[], parentNativeId: string | null, rootKey: RootKey) {
    let logicalIdx = parentNativeId === null ? rootLogicalIdx[rootKey] : 0;
    for (const item of children ?? []) {
      if (item.type === 'separator') continue; // Firefox 分隔线不同步
      if (item.unmodifiable === 'managed' || item.folderType === 'managed') continue;
      if (roots.ignoredRootIds.has(item.id)) continue;

      // Chromium「其他书签」第一层的「书签菜单」文件夹透明映射为 root_key = 'menu'
      if (
        TARGET_BROWSER !== 'firefox' &&
        rootKey === 'other' &&
        parentNativeId === null &&
        !item.url &&
        item.title?.trim() === BOOKMARKS_MENU_FOLDER_TITLE
      ) {
        walkChildren(item.children ?? [], null, 'menu');
        continue;
      }

      const isFolder = !item.url && item.type !== 'bookmark';
      out.push({
        native_id: String(item.id),
        parent_native_id: parentNativeId,
        root_key: rootKey,
        kind: isFolder ? 'folder' : 'bookmark',
        title: item.title ?? '',
        url: isFolder ? null : (item.url ?? null),
        index: logicalIdx++,
        date_added: typeof item.dateAdded === 'number' ? Math.round(item.dateAdded) : null,
      });

      if (isFolder && item.children?.length) {
        walkChildren(item.children, String(item.id), rootKey);
      }
    }
    if (parentNativeId === null) {
      rootLogicalIdx[rootKey] = logicalIdx;
    }
  }

  const topChildren = tree?.[0]?.children ?? [];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const topById = new Map<string, any>();
  for (const rootNode of topChildren) {
    if (!roots.ignoredRootIds.has(rootNode.id)) {
      topById.set(String(rootNode.id), rootNode);
    }
  }

  const orderedIds = (ids: string[], preferred: string | null): string[] => {
    const unique = Array.from(new Set(ids));
    return unique.sort((a, b) => (a === preferred ? -1 : b === preferred ? 1 : 0));
  };

  for (const id of orderedIds(roots.barIds, roots.preferredBarId)) {
    const rootNode = topById.get(id);
    if (rootNode) walkChildren(rootNode.children ?? [], null, 'bar');
  }
  for (const id of orderedIds(roots.menuIds, roots.preferredMenuId)) {
    const rootNode = topById.get(id);
    if (rootNode) walkChildren(rootNode.children ?? [], null, 'menu');
  }
  for (const id of orderedIds(roots.otherIds, roots.preferredOtherId)) {
    const rootNode = topById.get(id);
    if (rootNode) walkChildren(rootNode.children ?? [], null, 'other');
  }

  return out;
}

/** 确保目标写入父节点存在（在 Chromium 首次写入 root_key='menu' 时按需创建「书签菜单」文件夹） */
export async function resolveWriteParentId(
  parentNativeId: string | null,
  rootKey: RootKey,
  onRegisterEcho?: (parentId: string, title: string) => (() => void) | void
): Promise<string> {
  if (parentNativeId) return parentNativeId;
  const roots = await resolveRoots();
  if (rootKey === 'bar') return roots.preferredBarId;
  if (rootKey === 'menu') {
    if (roots.preferredMenuId) return roots.preferredMenuId;
    // Chromium 按需在「其他书签」下创建「书签菜单」（FR-04）
    const cancel = onRegisterEcho?.(roots.preferredOtherId, BOOKMARKS_MENU_FOLDER_TITLE);
    try {
      const created = await extApi.bookmarks.create({
        parentId: roots.preferredOtherId,
        title: BOOKMARKS_MENU_FOLDER_TITLE,
      });
      return String(created.id);
    } catch (error) {
      if (cancel) cancel();
      throw error;
    }
  }
  return roots.preferredOtherId;
}

/** 计算包含同父下移偏移与 Firefox 分隔线偏移后的实际插入下标（FR-04 第 5 条） */
export async function computeBrowserInsertIndex(
  parentId: string,
  logicalIndex: number | null,
  movingNativeId?: string
): Promise<number | undefined> {
  if (logicalIndex === null || logicalIndex < 0) return undefined;
  const children = await extApi.bookmarks.getChildren(parentId);
  if (TARGET_BROWSER !== 'firefox') {
    let target = logicalIndex;
    if (movingNativeId) {
      // Chromium bookmarks.move 在同父向下移动时按移除前下标计算插入点，需 +1 补齐偏移
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const oldIdx = children.findIndex((c: any) => String(c.id) === movingNativeId);
      if (oldIdx >= 0 && oldIdx < logicalIndex) {
        target = logicalIndex + 1;
      }
    }
    return Math.min(target, children.length);
  }
  // Firefox bookmarks.move 先移除原节点再按 index 插入；统计非分隔线兄弟时排除被移动节点自身
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const effectiveChildren = movingNativeId
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ? children.filter((c: any) => String(c.id) !== movingNativeId)
    : children;
  let nonSepSeen = 0;
  for (let i = 0; i < effectiveChildren.length; i++) {
    if (nonSepSeen === logicalIndex) return i;
    if (effectiveChildren[i].type !== 'separator') nonSepSeen++;
  }
  return effectiveChildren.length;
}
