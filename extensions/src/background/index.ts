import { bookmarksReady } from '../shared/adapter';
import { treeDigest, removeChecked } from '../shared/treeVerification';
import {
  computeBrowserInsertIndex,
  detectBrowserIdentity,
  exportWireTree,
  extApi,
  formatBrowserDisplayName,
  resolveNodeParentContext,
  resolveRoots,
  resolveWriteParentId,
  TARGET_BROWSER,
} from '../shared/adapter';
import { EchoGuard } from '../shared/echo';
import {
  MAX_PENDING_QUEUE,
  PROTOCOL_VERSION,
  TREE_CHUNK_SIZE,
  type CachedTopSite,
  type ExtensionUiState,
  type FolderSuggestionItem,
  type OpenUrlCandidateWire,
  type PopupSearchItem,
  type RootKey,
  type ServerMessage,
  type WireOp,
  type WireTreeNode,
} from '../shared/protocol';
import {
  bookmarkUrlKey,
  classifyMatchMode,
  findBestMatchingTab,
  isBlankNewTabUrl,
  type MinimalTab,
  type TabMatchMode,
} from '../shared/tabMatch';
import { DesktopTransport } from '../shared/transport';

const STORAGE_KEYS = {
  token: 'gogems_token',
  endpointId: 'gogems_endpoint_id',
  displayName: 'gogems_display_name',
  browserKind: 'gogems_browser_kind',
  browserName: 'gogems_browser_name',
  pendingQueue: 'gogems_pending_ops',
  restricted: 'gogems_self_check_restricted',
  needsReconcile: 'gogems_needs_reconcile',
  topSitesCache: 'gogems_top_sites_cache',
  topSitesAuto: 'gogems_top_sites_auto',
  reuseOpenTab: 'gogems_reuse_open_tab',
  language: 'gogems_language',
} as const;

const echoGuard = new EchoGuard();
const identity = detectBrowserIdentity();
if (TARGET_BROWSER === 'firefox' && typeof extApi?.runtime?.getBrowserInfo === 'function') {
  extApi.runtime.getBrowserInfo().then((info: { zen?: { version?: string } } | null) => {
    if (info?.zen) {
      identity.browserKind = 'zen';
      identity.browserName = 'Zen';
      if (info.zen.version) identity.browserVersion = info.zen.version;
      if (!uiState.paired && uiState.browserKind === 'firefox') {
        uiState.browserKind = 'zen';
        uiState.browserName = 'Zen';
      }
    }
  }).catch(() => {});
}

let isImporting = false;
let authenticated = false;
let flushingPendingQueue = false;
let preserveAuthErrorOnClose = false;
// A cached opt-in cannot authorize collection on a new connection.
let liveTopSitesEnabled = false;
// 严格串行化下行 op 写入与上行本地事件处理，避免高并发突发时乱序或重复创建
let incomingOpQueue: Promise<void> = Promise.resolve();
let localEventQueue: Promise<void> = Promise.resolve();
// 仅缓存已成功执行的下行 op_id -> new_native_id：
// - 重推已成功的 op_id 时直接重放 ack(ok: true) 解锁桌面端，避免重复写入
// - 失败的 op_id 绝不写入缓存，确保桌面端重试时正常重新执行并回报 ack（防止队头死锁）
const succeededIncomingOpIds = new Map<string, string | null>();
const pendingSearchReqs = new Map<string, (items: PopupSearchItem[]) => void>();
const pendingSuggestReqs = new Map<string, (items: FolderSuggestionItem[]) => void>();
const pendingBookmarkStatusReqs = new Map<string, (items: unknown[]) => void>();
const pendingBookmarkPrefsReqs = new Map<string, (prefs: unknown) => void>();
const pendingSetPrefsReqs = new Map<string, (res: { ok: boolean; error: string | null }) => void>();
const pendingTargetOpenReqs = new Map<
  string,
  (handled: boolean, error?: string, incognitoGuard?: boolean) => void
>();

function enqueueLocalEvent(task: () => Promise<void>): void {
  if (uiState.syncBlock) return;
  localEventQueue = localEventQueue.then(task).catch(() => {});
}

function recordSucceededIncomingOp(opId: string, newNativeId: string | null): void {
  succeededIncomingOpIds.set(opId, newNativeId);
  if (succeededIncomingOpIds.size > 5000) {
    const first = succeededIncomingOpIds.keys().next().value;
    if (first) succeededIncomingOpIds.delete(first);
  }
}

function enqueueIncomingOp(op: WireOp, expected?: string): void {
  incomingOpQueue = incomingOpQueue
    .then(async () => {
      if (succeededIncomingOpIds.has(op.op_id)) {
        const cachedNativeId = succeededIncomingOpIds.get(op.op_id) ?? null;
        transport.send({
          type: 'ack',
          v: PROTOCOL_VERSION,
          op_id: op.op_id,
          ok: true,
          new_native_id: cachedNativeId,
          error: null,
        });
        return;
      }
      await applyIncomingOp(op, expected);
    })
    .catch(() => {});
}
let uiState: ExtensionUiState = {
  connectionState: 'disconnected',
  paired: false,
  endpointId: null,
  displayName: null,
  verifyCode: null,
  pendingCount: 0,
  lastSyncAt: null,
  syncStatus: null,
  holdInfo: null,
  lastError: null,
  browserKind: identity.browserKind,
  browserName: identity.browserName,
  target: TARGET_BROWSER,
  topSites: [],
  topSitesAutoRecommend: false,
  hasTopSitesPermission: false,
  hasTabsPermission: false,
  reuseOpenTab: true,
  isProUnlocked: false,
  browsers: [],
};

const transport = new DesktopTransport({
  onOpen: () => {
    void handleTransportOpen();
  },
  onMessage: (msg) => {
    void handleServerMessage(msg);
  },
  onClose: (reason) => {
    authenticated = false;
    flushingPendingQueue = false;
    connectionGeneration++;
    liveTopSitesEnabled = false;
    uiState.syncStatus = null;
    uiState.pausedByPlan = false;
    if (preserveAuthErrorOnClose) {
      preserveAuthErrorOnClose = false;
      if (uiState.connectionState !== 'rejected') {
        uiState.connectionState = 'disconnected';
      }
    } else {
      uiState.connectionState = 'disconnected';
      uiState.lastError = reason;
    }
    broadcastUiState();
  },
});

// =========================================================================
// MV3 关键要求（FR-05）：所有书签事件监听必须在后台脚本最外层同步注册！
// =========================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
extApi.bookmarks?.onCreated?.addListener?.((id: string, node: any) => {
  const importing = isImporting;
  if (echoGuard.consume('create', {
    parentId: String(node.parentId ?? ''), title: node.title ?? '', url: node.url,
  })) return;
  enqueueLocalEvent(() => onLocalCreated(String(id), node, importing));
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
extApi.bookmarks?.onChanged?.addListener?.((id: string, info: any) => {
  if (echoGuard.consume('update', { nativeId: String(id), title: info.title, url: info.url })) return;
  enqueueLocalEvent(() => onLocalChanged(String(id), info));
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
extApi.bookmarks?.onMoved?.addListener?.((id: string, info: any) => {
  if (echoGuard.consume('move', { nativeId: String(id), parentId: String(info.parentId ?? '') })) return;
  enqueueLocalEvent(() => onLocalMoved(String(id), info));
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
extApi.bookmarks?.onRemoved?.addListener?.((id: string, info: any) => {
  if (echoGuard.consume('remove', { nativeId: String(id) })) return;
  enqueueLocalEvent(() => onLocalRemoved(String(id), info));
});

// Chromium 专属事件：先判断是否存在再注册（Firefox 没有，FR-05）
if (extApi.bookmarks?.onChildrenReordered?.addListener) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  extApi.bookmarks.onChildrenReordered.addListener((id: string, info: any) => {
    enqueueLocalEvent(() => onLocalReordered(String(id), info));
  });
}
if (extApi.bookmarks?.onImportBegan?.addListener) {
  extApi.bookmarks.onImportBegan.addListener(() => {
    isImporting = true;
  });
}
if (extApi.bookmarks?.onImportEnded?.addListener) {
  extApi.bookmarks.onImportEnded.addListener(() => {
    isImporting = false;
  });
}

// 定时唤醒（FR-05 / FR-06 / FR-26）：1 分钟检查连接、10 分钟上报树哈希、30 分钟上报 topSites
extApi.alarms.onAlarm.addListener((alarm: { name: string }) => {
  if (alarm.name === 'gogems-keepalive') {
    if (uiState.syncBlock === 'bookmarks_unavailable' && transport.isConnected()) {
      transport.disconnect();
    }
    if (!transport.isConnected()) {
      void connectDesktop();
    }
  } else if (alarm.name === 'gogems-tree-hash') {
    if (authenticated) {
      void reportTreeHash().catch(() => {});
    }
  } else if (alarm.name === 'gogems-top-sites') {
    if (authenticated) {
      void reportTopSitesIfPermitted().catch(() => {});
    }
  }
});

// FR-02 / v0.5.5：首次安装主扩展时自动打开欢迎与配对标签页（解决新装扩展默认折叠在右上角 🧩 菜单找不到入口的问题）
if (extApi.runtime?.onInstalled) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  extApi.runtime.onInstalled.addListener((details: any) => {
    if (details?.reason !== 'install') return;
    void (async () => {
      try {
        const auth = await loadSavedAuth();
        if (auth.token) return;
        const welcomeUrl = extApi.runtime.getURL('popup.html?welcome=1');
        await extApi.tabs.create({ url: welcomeUrl, active: true });
      } catch {
        // 个别受限测试环境忽略
      }
    })();
  });
}

// 监听可选权限动态变更（FR-14 / V25：授权或撤销 tabs / topSites 后立即同步桌面端）
if (extApi.permissions?.onAdded) {
  extApi.permissions.onAdded.addListener(() => {
    void reportTabsPermissionStatus();
  });
}
if (extApi.permissions?.onRemoved) {
  extApi.permissions.onRemoved.addListener(() => {
    void reportTabsPermissionStatus();
  });
}

// 弹窗消息通讯（FR-23 完整弹窗）
// eslint-disable-next-line @typescript-eslint/no-explicit-any
extApi.runtime.onMessage.addListener((msg: any, _sender: any, sendResponse: (r: any) => void) => {
  if (msg?.type === 'get_ui_state') {
    void refreshCachedUiState().then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'start_pairing') {
    void startPairingFlow().then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'reconnect') {
    if (uiState.syncBlock) transport.disconnect();
    void connectDesktop().then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'trigger_reconcile') {
    void sendFullTreeChunks('reconcile').then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'unpair') {
    void unpairLocal().then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'popup_search') {
    void handlePopupSearch(String(msg.query ?? '')).then((res) => sendResponse(res));
    return true;
  }
  if (msg?.type === 'popup_suggest_folders') {
    void handlePopupSuggestFolders(String(msg.url ?? ''), String(msg.title ?? '')).then((res) =>
      sendResponse(res)
    );
    return true;
  }
  if (msg?.type === 'popup_bookmark_sync_status') {
    void (async () => {
      await localEventQueue;
      if (!authenticated || !transport.isConnected()) return [];
      const reqId = `bookmark-status-${crypto.randomUUID()}`;
      return await new Promise<unknown[]>((resolve) => {
        const timer = setTimeout(() => { pendingBookmarkStatusReqs.delete(reqId); resolve([]); }, 5000);
        pendingBookmarkStatusReqs.set(reqId, (items) => { clearTimeout(timer); resolve(items); });
        if (!transport.send({ type: 'bookmark_sync_status', v: PROTOCOL_VERSION, req_id: reqId, native_id: String(msg.native_id) })) {
          clearTimeout(timer);
          pendingBookmarkStatusReqs.delete(reqId);
          resolve([]);
        }
      });
    })().then(sendResponse);
    return true;
  }
  if (msg?.type === 'popup_get_bookmark_prefs') {
    void (async () => {
      await localEventQueue;
      if (!authenticated || !transport.isConnected()) return null;
      const reqId = `bm-prefs-${crypto.randomUUID()}`;
      return await new Promise<unknown>((resolve) => {
        const timer = setTimeout(() => { pendingBookmarkPrefsReqs.delete(reqId); resolve(null); }, 4000);
        pendingBookmarkPrefsReqs.set(reqId, (prefs) => { clearTimeout(timer); resolve(prefs); });
        if (!transport.send({
          type: 'get_bookmark_prefs',
          v: PROTOCOL_VERSION,
          req_id: reqId,
          native_id: msg.native_id ? String(msg.native_id) : null,
          folder_native_id: msg.folder_native_id ? String(msg.folder_native_id) : null,
          url: msg.url ? String(msg.url) : null,
        })) {
          clearTimeout(timer);
          pendingBookmarkPrefsReqs.delete(reqId);
          resolve(null);
        }
      });
    })().then(sendResponse);
    return true;
  }
  if (msg?.type === 'popup_set_bookmark_prefs') {
    void (async () => {
      await localEventQueue;
      if (!authenticated || !transport.isConnected()) return { ok: false, error: 'disconnected' };
      const reqId = `set-prefs-${crypto.randomUUID()}`;
      return await new Promise<{ ok: boolean; error: string | null }>((resolve) => {
        const timer = setTimeout(() => { pendingSetPrefsReqs.delete(reqId); resolve({ ok: false, error: 'timeout' }); }, 5000);
        pendingSetPrefsReqs.set(reqId, (res) => { clearTimeout(timer); resolve(res); });
        if (!transport.send({
          type: 'set_bookmark_prefs',
          v: PROTOCOL_VERSION,
          req_id: reqId,
          native_id: String(msg.native_id ?? ''),
          url: msg.url ? String(msg.url) : null,
          default_endpoint_id: msg.default_endpoint_id ? String(msg.default_endpoint_id) : null,
          clear_default_endpoint: Boolean(msg.clear_default_endpoint),
          incognito_mode: msg.incognito_mode ? String(msg.incognito_mode) : null,
          set_incognito_mode: Boolean(msg.set_incognito_mode),
        })) {
          clearTimeout(timer);
          pendingSetPrefsReqs.delete(reqId);
          resolve({ ok: false, error: 'disconnected' });
        }
      });
    })().then(sendResponse);
    return true;
  }
  if (msg?.type === 'popup_record_open') {
    if (authenticated && msg.url) {
      transport.send({
        type: 'opened',
        v: PROTOCOL_VERSION,
        url: String(msg.url),
        via: String(msg.via ?? 'popup'),
      });
    }
    sendResponse({ ok: true });
    return false;
  }
  if (msg?.type === 'popup_open_in_target' || msg?.type === 'popup_search_web_in_target') {
    const isWebSearch = msg.type === 'popup_search_web_in_target';
    if (authenticated && (isWebSearch ? msg.query : msg.url)) {
      const reqId = `popup-open-${crypto.randomUUID()}`;
      const timer = setTimeout(() => {
        pendingTargetOpenReqs.delete(reqId);
        sendResponse({ ok: false, error: 'timeout' });
      }, 8000);
      pendingTargetOpenReqs.set(reqId, (handled, error, incognitoGuard) => {
        clearTimeout(timer);
        sendResponse({
          ok: handled,
          incognito_guard: Boolean(incognitoGuard),
          error: handled || incognitoGuard ? null : (error ?? 'open_failed'),
        });
      });
      const sent = transport.send(isWebSearch ? {
        type: 'search_web_in_target',
        v: PROTOCOL_VERSION,
        req_id: reqId,
        query: String(msg.query),
      } : {
        type: 'open_in_target',
        v: PROTOCOL_VERSION,
        req_id: reqId,
        url: String(msg.url),
        bookmark_gid: msg.bookmark_gid ? String(msg.bookmark_gid) : null,
        target_endpoint_id: msg.target_endpoint_id ? String(msg.target_endpoint_id) : null,
        user_explicit_target: Boolean(msg.user_explicit_target),
        via: String(msg.via ?? 'popup'),
        force_new_tab: Boolean(msg.force_new_tab),
        incognito: Boolean(msg.incognito),
        incognito_override: typeof msg.incognito_override === 'boolean' ? msg.incognito_override : null,
        bypass_paused_guard: Boolean(msg.bypass_paused_guard),
      });
      if (!sent) {
        clearTimeout(timer);
        pendingTargetOpenReqs.delete(reqId);
        sendResponse({ ok: false, error: 'disconnected' });
      }
      return true;
    }
    sendResponse({ ok: false, error: 'disconnected' });
    return false;
  }
  if (msg?.type === 'popup_open_local') {
    void handlePopupOpenLocal(
      String(msg.url ?? ''),
      Boolean(msg.force_new_tab),
      String(msg.via ?? 'popup'),
      Boolean(msg.incognito)
    ).then((res) => sendResponse(res));
    return true;
  }
  if (msg?.type === 'popup_check_open_urls') {
    const candidates: OpenUrlCandidateWire[] = Array.isArray(msg.candidates) ? msg.candidates : [];
    void checkOpenUrlsLocally(candidates).then((res) => sendResponse(res));
    return true;
  }
  if (msg?.type === 'popup_tabs_permission_changed') {
    void reportTabsPermissionStatus().then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'popup_report_top_sites') {
    void reportTopSitesIfPermitted().then(() => sendResponse(uiState));
    return true;
  }
  return false;
});

function setupAlarms(): void {
  const specs: Array<[string, number]> = [
    ['gogems-keepalive', 1],
    ['gogems-tree-hash', 10],
    ['gogems-top-sites', 30],
  ];
  for (const [name, periodInMinutes] of specs) {
    if (typeof extApi.alarms?.get === 'function') {
      void Promise.resolve(extApi.alarms.get(name))
        .then((existing) => {
          if (!existing) extApi.alarms.create(name, { periodInMinutes });
        })
        .catch(() => {
          extApi.alarms.create(name, { periodInMinutes });
        });
    } else {
      extApi.alarms.create(name, { periodInMinutes });
    }
  }
}

async function refreshCachedUiState(): Promise<void> {
  const data = await extApi.storage.local.get([
    STORAGE_KEYS.topSitesCache,
    STORAGE_KEYS.topSitesAuto,
    STORAGE_KEYS.reuseOpenTab,
    STORAGE_KEYS.pendingQueue,
  ]);
  if (Array.isArray(data[STORAGE_KEYS.pendingQueue])) {
    uiState.pendingCount = data[STORAGE_KEYS.pendingQueue].length;
  }
  if (Array.isArray(data[STORAGE_KEYS.topSitesCache])) {
    uiState.topSites = data[STORAGE_KEYS.topSitesCache];
  }
  if (typeof data[STORAGE_KEYS.topSitesAuto] === 'boolean') {
    uiState.topSitesAutoRecommend = data[STORAGE_KEYS.topSitesAuto];
  }
  if (typeof data[STORAGE_KEYS.reuseOpenTab] === 'boolean') {
    uiState.reuseOpenTab = data[STORAGE_KEYS.reuseOpenTab];
  }
  try {
    uiState.hasTopSitesPermission = Boolean(
      await extApi.permissions?.contains({ permissions: ['topSites'] })
    );
  } catch {
    uiState.hasTopSitesPermission = false;
  }
  uiState.hasTabsPermission = await checkTabsPermission();
}

async function checkTabsPermission(): Promise<boolean> {
  try {
    return Boolean(await extApi.permissions?.contains({ permissions: ['tabs'] }));
  } catch {
    return false;
  }
}

async function reportTabsPermissionStatus(): Promise<void> {
  const hasTabs = await checkTabsPermission();
  uiState.hasTabsPermission = hasTabs;
  try {
    uiState.hasTopSitesPermission = Boolean(
      await extApi.permissions?.contains({ permissions: ['topSites'] })
    );
  } catch {
    // ignore
  }
  if (authenticated) {
    transport.send({
      type: 'tabs_permission_status',
      v: PROTOCOL_VERSION,
      has_tabs_permission: hasTabs,
    });
  }
  broadcastUiState();
}

async function queryNormalWindowTabs(): Promise<{
  tabs: MinimalTab[];
  focusedWindowId: number | null;
}> {
  let focusedWindowId: number | null = null;
  let normalWindowIds: Set<number> | null = null;
  try {
    if (extApi.windows?.getAll) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const wins: any[] = await extApi.windows.getAll({ windowTypes: ['normal'] });
      normalWindowIds = new Set<number>();
      for (const w of wins ?? []) {
        if (w.incognito) continue;
        if (typeof w.id === 'number') {
          normalWindowIds.add(w.id);
          if (w.focused) focusedWindowId = w.id;
        }
      }
    }
  } catch {
    // ignore
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawTabs: any[] = (await extApi.tabs.query({})) ?? [];
  const tabs: MinimalTab[] = rawTabs.filter((t) => {
    if (t.incognito === true) return false;
    if (normalWindowIds && typeof t.windowId === 'number' && !normalWindowIds.has(t.windowId)) {
      return false;
    }
    return true;
  });
  return { tabs, focusedWindowId };
}

/** FR-14 / V26：激活已有标签页并恢复最小化窗口；严禁传 `url`，绝不刷新页面 */
async function activateExistingTab(hit: MinimalTab): Promise<void> {
  if (typeof hit.windowId === 'number' && extApi.windows?.update) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const win: any = extApi.windows.get ? await extApi.windows.get(hit.windowId) : null;
      if (win?.state === 'minimized') {
        await extApi.windows.update(hit.windowId, { state: 'normal', focused: true });
      } else {
        await extApi.windows.update(hit.windowId, { focused: true });
      }
    } catch {
      try {
        await extApi.windows.update(hit.windowId, { focused: true });
      } catch {
        // ignore
      }
    }
  }
  if (typeof hit.id === 'number') {
    await extApi.tabs.update(hit.id, { active: true });
  }
}

async function checkOpenUrlsLocally(
  candidates: OpenUrlCandidateWire[]
): Promise<{ matchedIds: string[]; hasTabsPermission: boolean }> {
  const hasTabs = await checkTabsPermission();
  uiState.hasTabsPermission = hasTabs;
  if (!hasTabs || !uiState.reuseOpenTab || candidates.length === 0) {
    return { matchedIds: [], hasTabsPermission: hasTabs };
  }
  try {
    const { tabs, focusedWindowId } = await queryNormalWindowTabs();
    const matchedIds: string[] = [];
    for (const c of candidates.slice(0, 20)) {
      const mode: TabMatchMode = c.match_mode ?? classifyMatchMode(c.url);
      const hit = findBestMatchingTab(tabs, focusedWindowId, c.url, mode);
      if (hit) matchedIds.push(c.id);
    }
    return { matchedIds, hasTabsPermission: true };
  } catch {
    return { matchedIds: [], hasTabsPermission: hasTabs };
  }
}

function isSafeWebUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

async function handlePopupOpenLocal(
  url: string,
  forceNewTab: boolean,
  via: string,
  incognito = false
): Promise<{ ok: boolean; switched: boolean; error?: string }> {
  if (!url || !isSafeWebUrl(url)) {
    return { ok: false, switched: false, error: 'invalid_url' };
  }
  // FR-14 build 23：无痕打开绝不上报 opened 热度事件，也不做普通窗口标签页查重
  if (incognito) {
    try {
      await extApi.windows.create({ url, incognito: true });
      // Chromium 未勾选「允许在无痕模式下运行」时返回 undefined 且不抛错，视为成功
      return { ok: true, switched: false };
    } catch (e) {
      return {
        ok: false,
        switched: false,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }
  const hasTabs = await checkTabsPermission();
  uiState.hasTabsPermission = hasTabs;

  if (!forceNewTab && uiState.reuseOpenTab && hasTabs) {
    try {
      const { tabs, focusedWindowId } = await queryNormalWindowTabs();
      const mode = classifyMatchMode(url);
      const hit = findBestMatchingTab(tabs, focusedWindowId, url, mode);
      if (hit) {
        await activateExistingTab(hit);
        if (authenticated) {
          transport.send({ type: 'opened', v: PROTOCOL_VERSION, url, via });
        }
        return { ok: true, switched: true };
      }
    } catch {
      // 降级为新建标签页
    }
  }

  // FR-23：未命中已有标签页时，若当前活动标签页已是浏览器空白新标签页且未强制新开，则原位打开
  try {
    const activeTabs = await extApi.tabs.query({ active: true, currentWindow: true });
    const current = activeTabs?.[0];
    if (!forceNewTab && current?.id && !current.incognito && isBlankNewTabUrl(current.url)) {
      await extApi.tabs.update(current.id, { url, active: true });
    } else {
      await extApi.tabs.create({
        url,
        index: typeof current?.index === 'number' ? current.index + 1 : undefined,
        active: true,
      });
    }
    if (authenticated) {
      transport.send({ type: 'opened', v: PROTOCOL_VERSION, url, via });
    }
    return { ok: true, switched: false };
  } catch (e) {
    return {
      ok: false,
      switched: false,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

async function handleDesktopSearchWeb(msg: Extract<ServerMessage, { type: 'search_web' }>): Promise<void> {
  let error: string | null = null;
  try {
    if (typeof extApi.search?.query === 'function') {
      await extApi.search.query({ text: msg.query, disposition: 'NEW_TAB' });
    } else if (TARGET_BROWSER === 'firefox' && typeof extApi.search?.search === 'function') {
      await extApi.search.search({ query: msg.query });
    } else {
      error = 'browser_search_unavailable';
    }
  } catch (e) {
    error = (e instanceof Error ? e.message : String(e)) || 'browser_search_failed';
  }

  // 浏览器已接收搜索后立即回执，窗口聚焦耗时不应触发桌面端再次搜索。
  transport.send({
    type: 'search_web_result',
    v: PROTOCOL_VERSION,
    req_id: msg.req_id,
    ok: error === null,
    error,
  });

  if (error === null) {
    try {
      const win = await extApi.windows.getLastFocused({ windowTypes: ['normal'] });
      if (typeof win?.id === 'number') {
        await extApi.windows.update(
          win.id,
          win.state === 'minimized' ? { state: 'normal', focused: true } : { focused: true }
        );
      }
    } catch {
      // 搜索已提交，窗口聚焦失败时仍回报成功，避免桌面端再开一个搜索页。
    }
  }
}

async function handleDesktopOpenUrl(msg: Extract<ServerMessage, { type: 'open_url' }>): Promise<void> {
  const reqId = msg.req_id ?? '';
  const hasTabs = await checkTabsPermission();
  uiState.hasTabsPermission = hasTabs;

  // FR-14 build 23：无痕窗口打开（Chromium 零额外权限、无需开启「在无痕模式下运行」，支持单条及文件夹批量同窗打开）
  if (msg.incognito) {
    const targetUrls = Array.isArray(msg.urls) && msg.urls.length > 0 ? msg.urls : [msg.url];
    try {
      await extApi.windows.create({
        url: targetUrls.length > 1 ? targetUrls : targetUrls[0],
        incognito: true,
      });
      if (typeof msg.close_tab_id === 'number') {
        try {
          await extApi.tabs.remove(msg.close_tab_id);
        } catch {
          // 空白新标签页可能已被用户关闭
        }
      }
      if (reqId) {
        transport.send({
          type: 'open_url_result',
          v: PROTOCOL_VERSION,
          req_id: reqId,
          switched: false,
          tab_id: null,
          has_tabs_permission: hasTabs,
          error: null,
        });
      }
    } catch (e) {
      if (reqId) {
        transport.send({
          type: 'open_url_result',
          v: PROTOCOL_VERSION,
          req_id: reqId,
          switched: false,
          tab_id: null,
          has_tabs_permission: hasTabs,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    return;
  }

  const shouldReuse = msg.reuse !== false && hasTabs;
  const mode: TabMatchMode = msg.match_mode ?? classifyMatchMode(msg.url);

  try {
    if (shouldReuse) {
      const { tabs, focusedWindowId } = await queryNormalWindowTabs();
      const hit = findBestMatchingTab(tabs, focusedWindowId, msg.url, mode);
      if (hit && typeof hit.id === 'number') {
        await activateExistingTab(hit);
        if (typeof msg.close_tab_id === 'number' && msg.close_tab_id !== hit.id) {
          try {
            await extApi.tabs.remove(msg.close_tab_id);
          } catch {
            // 空白新标签页可能已被用户手动关闭
          }
        }
        if (reqId) {
          transport.send({
            type: 'open_url_result',
            v: PROTOCOL_VERSION,
            req_id: reqId,
            switched: true,
            tab_id: hit.id,
            has_tabs_permission: true,
            error: null,
          });
        }
        return;
      }
    }

    // 未命中已有标签页或强制新开：若来自空白新标签页委托且非强制新开，直接在原位跳转；否则新建普通标签页
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let openedTab: any = null;
    if (typeof msg.close_tab_id === 'number' && msg.reuse !== false) {
      try {
        openedTab = await extApi.tabs.update(msg.close_tab_id, { url: msg.url, active: true });
      } catch {
        openedTab = null;
      }
    }
    if (!openedTab) {
      openedTab = await extApi.tabs.create({ url: msg.url, active: true });
    }
    if (openedTab?.windowId && extApi.windows?.update) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const win: any = extApi.windows.get ? await extApi.windows.get(openedTab.windowId) : null;
        if (win?.state === 'minimized') {
          await extApi.windows.update(openedTab.windowId, { state: 'normal', focused: true });
        } else {
          await extApi.windows.update(openedTab.windowId, { focused: true });
        }
      } catch {
        // ignore
      }
    }
    if (reqId) {
      transport.send({
        type: 'open_url_result',
        v: PROTOCOL_VERSION,
        req_id: reqId,
        switched: false,
        tab_id: typeof openedTab?.id === 'number' ? openedTab.id : null,
        has_tabs_permission: hasTabs,
        error: null,
      });
    }
  } catch (e) {
    if (reqId) {
      transport.send({
        type: 'open_url_result',
        v: PROTOCOL_VERSION,
        req_id: reqId,
        switched: false,
        tab_id: null,
        has_tabs_permission: hasTabs,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }
}

async function reportTopSitesIfPermitted(): Promise<void> {
  if (!authenticated || !liveTopSitesEnabled) return;
  try {
    const granted = await extApi.permissions?.contains({ permissions: ['topSites'] });
    uiState.hasTopSitesPermission = Boolean(granted);
    if (!authenticated || !liveTopSitesEnabled || !granted || !extApi.topSites?.get) return;
    // FR-26：Firefox 传 { limit: 24, onePerDomain: true }，Chromium 不传参数
    const rawList: Array<{ url?: string; title?: string }> =
      TARGET_BROWSER === 'firefox'
        ? await extApi.topSites.get({ limit: 24, onePerDomain: true })
        : await extApi.topSites.get();
    if (!authenticated || !liveTopSitesEnabled) return;
    const items = (rawList ?? [])
      .filter((x) => Boolean(x.url))
      .map((x, idx) => ({
        url: String(x.url),
        title: String(x.title ?? x.url),
        rank: idx,
      }));
    transport.send({
      type: 'top_sites_report',
      v: PROTOCOL_VERSION,
      items,
    });
  } catch {
    // 忽略未授权或浏览器不支持
  }
}

async function handlePopupSearch(
  query: string
): Promise<{ offlineFallback: boolean; items: PopupSearchItem[] }> {
  const q = query.trim();
  if (!q) return { offlineFallback: false, items: [] };

  if (authenticated && transport.isConnected()) {
    const reqId = `srch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingSearchReqs.delete(reqId);
        void fallbackLocalBookmarkSearch(q).then((items) =>
          resolve({ offlineFallback: true, items })
        );
      }, 1500);
      pendingSearchReqs.set(reqId, (items) => {
        clearTimeout(timer);
        resolve({ offlineFallback: false, items });
      });
      transport.send({ type: 'search', v: PROTOCOL_VERSION, req_id: reqId, query: q });
    });
  }

  // FR-23：桌面端未运行时退化为本地浏览器 bookmarks.search
  const items = await fallbackLocalBookmarkSearch(q);
  return { offlineFallback: true, items };
}

async function fallbackLocalBookmarkSearch(query: string): Promise<PopupSearchItem[]> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const raw: any[] = await extApi.bookmarks.search(query);
    return raw
      .filter((n) => Boolean(n.url))
      .slice(0, 20)
      .map((n) => {
        let domain = '';
        try {
          domain = new URL(n.url).hostname;
        } catch {
          domain = '';
        }
        return {
          gid: String(n.id),
          title: String(n.title || n.url),
          url: String(n.url),
          domain,
          folder_path: '本浏览器收藏',
          semantic_match: false,
        };
      });
  } catch {
    return [];
  }
}

async function handlePopupSuggestFolders(
  url: string,
  title: string
): Promise<FolderSuggestionItem[]> {
  if (!authenticated || !transport.isConnected()) return [];
  const reqId = `sug-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingSuggestReqs.delete(reqId);
      resolve([]);
    }, 7000);
    pendingSuggestReqs.set(reqId, (suggestions) => {
      clearTimeout(timer);
      resolve(suggestions);
    });
    transport.send({
      type: 'suggest_folders',
      v: PROTOCOL_VERSION,
      req_id: reqId,
      url,
      title,
    });
  });
}

function broadcastUiState(): void {
  try {
    extApi.runtime.sendMessage({ type: 'ui_state_updated', state: uiState }).catch?.(() => {});
  } catch {
    // 弹窗未打开时忽略
  }
}

function makeOpId(): string {
  return `ext-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function loadSavedAuth(): Promise<{
  token: string | null;
  endpointId: string | null;
  displayName: string | null;
  browserKind: string | null;
  browserName: string | null;
}> {
  const data = await extApi.storage.local.get([
    STORAGE_KEYS.token,
    STORAGE_KEYS.endpointId,
    STORAGE_KEYS.displayName,
    STORAGE_KEYS.browserKind,
    STORAGE_KEYS.browserName,
  ]);
  return {
    token: data[STORAGE_KEYS.token] ?? null,
    endpointId: data[STORAGE_KEYS.endpointId] ?? null,
    displayName: data[STORAGE_KEYS.displayName] ?? null,
    browserKind: data[STORAGE_KEYS.browserKind] ?? null,
    browserName: data[STORAGE_KEYS.browserName] ?? null,
  };
}

async function applyVerifiedBrowserIdentity(
  browserKind?: string | null,
  browserName?: string | null
): Promise<void> {
  const nextKind = browserKind?.trim().toLowerCase() || uiState.browserKind || identity.browserKind;
  const nextName = formatBrowserDisplayName(
    nextKind,
    browserName || uiState.browserName || identity.browserName,
    uiState.language
  );
  const changed = uiState.browserKind !== nextKind || uiState.browserName !== nextName;
  uiState.browserKind = nextKind;
  uiState.browserName = nextName;
  await extApi.storage.local.set({
    [STORAGE_KEYS.browserKind]: nextKind,
    [STORAGE_KEYS.browserName]: nextName,
  });
  if (changed) {
    broadcastUiState();
  }
}

async function connectDesktop(): Promise<void> {
  const [auth, pendingData] = await Promise.all([
    loadSavedAuth(),
    extApi.storage.local.get([STORAGE_KEYS.pendingQueue]),
  ]);
  uiState.paired = Boolean(auth.token);
  uiState.endpointId = auth.endpointId;
  uiState.displayName = auth.displayName;
  if (Array.isArray(pendingData[STORAGE_KEYS.pendingQueue])) {
    uiState.pendingCount = pendingData[STORAGE_KEYS.pendingQueue].length;
  }
  if (auth.browserKind) {
    uiState.browserKind = auth.browserKind;
  }
  if (auth.browserName) {
    uiState.browserName = auth.browserName;
  }
  preserveAuthErrorOnClose = false;
  uiState.connectionState = 'connecting';
  uiState.lastError = null;
  broadcastUiState();
  await transport.connect();
}

async function startPairingFlow(): Promise<void> {
  preserveAuthErrorOnClose = false;
  uiState.verifyCode = null;
  uiState.connectionState = 'pairing';
  uiState.lastError = null;
  broadcastUiState();

  transport.disconnect();
  await transport.connect();
}

async function unpairLocal(preservedReason?: string | null): Promise<void> {
  preserveAuthErrorOnClose = Boolean(preservedReason);
  authenticated = false;
  flushingPendingQueue = false;
  uiState = {
    ...uiState,
    connectionState: 'disconnected',
    paired: false,
    endpointId: null,
    displayName: null,
    verifyCode: null,
    holdInfo: null,
    syncBlock: undefined,
    pausedByPlan: false,
    lastError: preservedReason ?? null,
  };
  transport.disconnect();
  await extApi.storage.local.remove([
    STORAGE_KEYS.token,
    STORAGE_KEYS.endpointId,
    STORAGE_KEYS.displayName,
  ]);
  broadcastUiState();
}

let connectionGeneration = 0;
let localBookmarksReady = false;
async function handleTransportOpen(): Promise<void> {
  const generation = ++connectionGeneration;
  const auth = await loadSavedAuth();
  if (generation !== connectionGeneration) return;
  if (auth.token) {
    const ready = await bookmarksReady();
    if (generation !== connectionGeneration) return;
    localBookmarksReady = ready;
    transport.send({
      type: 'auth',
      v: PROTOCOL_VERSION,
      token: auth.token,
      extension_version: extApi.runtime.getManifest().version,
      bookmarks_ready: ready,
      browser_version: identity.browserVersion,
    });
  } else {
    uiState.verifyCode = null;
    uiState.connectionState = 'pairing';
    broadcastUiState();
    transport.send({
      type: 'pair_request',
      v: PROTOCOL_VERSION,
      browser_kind: identity.browserKind,
      browser_name: identity.browserName,
      browser_version: identity.browserVersion,
      extension_role: 'main',
      verify_code: '',
    });
  }
}

async function handleServerMessage(msg: ServerMessage): Promise<void> {
  if (uiState.syncBlock && !['auth_result','error','pong','pair_result','pair_pending'].includes(msg.type)) return;
  switch (msg.type) {
    case 'pair_pending': {
      uiState.connectionState = 'pairing';
      uiState.lastError = null;
      await applyVerifiedBrowserIdentity(msg.browser_kind, msg.browser_name);
      broadcastUiState();
      break;
    }

    case 'pair_result': {
      await applyVerifiedBrowserIdentity(msg.browser_kind, msg.browser_name);
      if (msg.approved && msg.token && msg.endpoint_id) {
        const resolvedName = msg.browser_name || uiState.browserName || identity.browserName;
        await extApi.storage.local.set({
          [STORAGE_KEYS.token]: msg.token,
          [STORAGE_KEYS.endpointId]: msg.endpoint_id,
          [STORAGE_KEYS.displayName]: resolvedName,
        });
        uiState.paired = true;
        uiState.endpointId = msg.endpoint_id;
        uiState.displayName = resolvedName;
        uiState.verifyCode = null;
        uiState.lastError = null;
        broadcastUiState();
        // 拿到令牌后重新建连走标准 auth 流程
        transport.disconnect();
        await connectDesktop();
      } else {
        uiState.connectionState = 'rejected';
        uiState.lastError = msg.reason ?? '配对请求被拒绝';
        broadcastUiState();
      }
      break;
    }

    case 'auth_result': {
      if (msg.ok) {
        liveTopSitesEnabled = false;
        const generation = connectionGeneration;
        authenticated = false;
        // Older desktops can still reply with the pre-migration restricted statuses.
        uiState.syncBlock = ['unverified_browser', 'read_only', 'pending_self_check'].includes(msg.status ?? '')
          ? 'unverified_browser' : ['connection_paused', 'check_paused'].includes(msg.status ?? '')
          ? 'connection_paused' : !localBookmarksReady || msg.status === 'bookmarks_unavailable' ? 'bookmarks_unavailable' : undefined;
        uiState.paired = true;
        uiState.endpointId = msg.endpoint_id;
        uiState.pausedByPlan = msg.paused_by_plan === true;
        if (typeof msg.language === 'string' && msg.language) {
          uiState.language = msg.language;
          await extApi.storage.local.set({ [STORAGE_KEYS.language]: msg.language });
        }
        await applyVerifiedBrowserIdentity(msg.browser_kind, msg.display_name);
        uiState.displayName = msg.display_name ?? uiState.browserName;
        if (generation !== connectionGeneration) return;
        if (uiState.syncBlock) {
          uiState.connectionState = 'html';
          await extApi.storage.local.set({ [STORAGE_KEYS.restricted]: true });
          broadcastUiState();
          break;
        }
        // Resume only after the new authentication. Preserve pending offline
        // edits captured before a previously misidentified browser was isolated.
        const saved = await extApi.storage.local.get([STORAGE_KEYS.restricted]);
        if (saved[STORAGE_KEYS.restricted]) {
          await extApi.storage.local.set({ [STORAGE_KEYS.restricted]: false });
        }
        if (generation !== connectionGeneration) return;
        authenticated = true;
        uiState.connectionState = msg.status === 'held' ? 'held' : 'online';
        if (typeof msg.reuse_open_tab === 'boolean') {
          uiState.reuseOpenTab = msg.reuse_open_tab;
          await extApi.storage.local.set({ [STORAGE_KEYS.reuseOpenTab]: msg.reuse_open_tab });
        }
        if (typeof msg.is_pro_unlocked === 'boolean') {
          uiState.isProUnlocked = msg.is_pro_unlocked;
        }
        if (Array.isArray(msg.browsers)) {
          uiState.browsers = msg.browsers;
        }
        uiState.lastError = null;
        broadcastUiState();

        // FR-06 / FR-14 / FR-26：重连后上报 tabs 权限态、冲刷待发队列、分块上报完整收藏树并上报 topSites
        flushingPendingQueue = true;
        try {
          await reportTabsPermissionStatus();
          await withPendingQueue(flushPendingQueue);
        } finally {
          flushingPendingQueue = false;
        }
        await sendFullTreeChunks('reconcile').catch(() => {});
      } else {
        authenticated = false;
        const reasonText = msg.reason ?? '认证失败';
        const isInvalidToken =
          msg.error_code === 'invalid_token' ||
          /令牌无效|invalid[_\s-]?token/i.test(reasonText);
        if (isInvalidToken) {
          await unpairLocal('连接已失效，请重新配对');
        } else {
          preserveAuthErrorOnClose = true;
          uiState.connectionState = 'rejected';
          uiState.lastError = reasonText;
          broadcastUiState();
        }
      }
      break;
    }

    case 'op': {
      enqueueIncomingOp(msg.op, msg.expected_subtree);
      break;
    }

    case 'ack': {
      if (msg.ok) {
        uiState.lastSyncAt = Date.now();
        await withPendingQueue(() => removePendingOp(msg.op_id));
        broadcastUiState();
      }
      break;
    }

    case 'request_tree': {
      await sendFullTreeChunks(msg.purpose, msg.sync_session_id);
      break;
    }

    case 'batch_hold': {
      uiState.connectionState = 'held';
      uiState.holdInfo = {
        kind: msg.kind,
        count: msg.count,
        reason: msg.reason,
      };
      broadcastUiState();
      break;
    }

    case 'open_url': {
      await handleDesktopOpenUrl(msg);
      break;
    }

    case 'search_web': {
      await handleDesktopSearchWeb(msg);
      break;
    }

    case 'check_open_urls': {
      const res = await checkOpenUrlsLocally(msg.candidates ?? []);
      transport.send({
        type: 'check_open_urls_result',
        v: PROTOCOL_VERSION,
        req_id: msg.req_id,
        matched_ids: res.matchedIds,
        has_tabs_permission: res.hasTabsPermission,
      });
      break;
    }

    case 'open_extension_page': {
      try {
        const url = extApi.runtime.getURL(msg.path || 'popup.html?grant=tabs');
        const tab = await extApi.tabs.create({ url, active: true });
        if (tab?.windowId && extApi.windows?.update) {
          await extApi.windows.update(tab.windowId, { focused: true });
        }
      } catch {
        // ignore
      }
      break;
    }

    case 'search_result': {
      const cb = pendingSearchReqs.get(msg.req_id);
      if (cb) {
        pendingSearchReqs.delete(msg.req_id);
        cb(msg.items ?? []);
      }
      break;
    }

    case 'open_in_target_result': {
      const callback = pendingTargetOpenReqs.get(msg.req_id);
      if (callback) {
        pendingTargetOpenReqs.delete(msg.req_id);
        callback(msg.handled, msg.error, msg.incognito_guard);
      }
      break;
    }

    case 'suggest_folders_result': {
      const cb = pendingSuggestReqs.get(msg.req_id);
      if (cb) {
        pendingSuggestReqs.delete(msg.req_id);
        cb(msg.suggestions ?? []);
      }
      break;
    }

    case 'bookmark_sync_status_result': {
      const callback = pendingBookmarkStatusReqs.get(msg.req_id);
      if (callback) {
        pendingBookmarkStatusReqs.delete(msg.req_id);
        callback(msg.items ?? []);
      }
      break;
    }

    case 'bookmark_prefs_result': {
      const callback = pendingBookmarkPrefsReqs.get(msg.req_id);
      if (callback) {
        pendingBookmarkPrefsReqs.delete(msg.req_id);
        callback({
          gid: msg.gid,
          default_endpoint_id: msg.default_endpoint_id,
          incognito_mode: msg.incognito_mode,
          effective_incognito: Boolean(msg.effective_incognito),
          folder_effective_incognito:
            typeof msg.folder_effective_incognito === 'boolean'
              ? msg.folder_effective_incognito
              : undefined,
          inherited_incognito: Boolean(msg.inherited_incognito),
          incognito_paused: Boolean(msg.incognito_paused),
          folder_opener_name: msg.folder_opener_name,
          folder_opener_kind: msg.folder_opener_kind,
        });
      }
      break;
    }

    case 'set_bookmark_prefs_result': {
      const callback = pendingSetPrefsReqs.get(msg.req_id);
      if (callback) {
        pendingSetPrefsReqs.delete(msg.req_id);
        callback({ ok: Boolean(msg.ok), error: msg.error ?? null });
      }
      break;
    }

    case 'top_sites': {
      const list: CachedTopSite[] = msg.items ?? [];
      uiState.topSites = list;
      const wasEnabled = liveTopSitesEnabled;
      liveTopSitesEnabled = authenticated && msg.auto_recommend === true;
      uiState.topSitesAutoRecommend = liveTopSitesEnabled;
      if (!wasEnabled && liveTopSitesEnabled) void reportTopSitesIfPermitted();
      if (typeof msg.reuse_open_tab === 'boolean') {
        uiState.reuseOpenTab = msg.reuse_open_tab;
      }
      if (typeof msg.language === 'string' && msg.language) {
        uiState.language = msg.language;
      }
      await extApi.storage.local.set({
        [STORAGE_KEYS.topSitesCache]: list,
        [STORAGE_KEYS.topSitesAuto]: msg.auto_recommend,
        [STORAGE_KEYS.reuseOpenTab]: uiState.reuseOpenTab,
        ...(uiState.language ? { [STORAGE_KEYS.language]: uiState.language } : {}),
      });
      broadcastUiState();
      break;
    }

    case 'settings_sync': {
      if (typeof msg.reuse_open_tab === 'boolean') {
        uiState.reuseOpenTab = msg.reuse_open_tab;
      }
      if (typeof msg.language === 'string' && msg.language) {
        uiState.language = msg.language;
      }
      if (typeof msg.is_pro_unlocked === 'boolean') {
        uiState.isProUnlocked = msg.is_pro_unlocked;
      }
      if (Array.isArray(msg.browsers)) {
        uiState.browsers = msg.browsers;
      }
      await extApi.storage.local.set({
        [STORAGE_KEYS.reuseOpenTab]: uiState.reuseOpenTab,
        ...(uiState.language ? { [STORAGE_KEYS.language]: uiState.language } : {}),
      });
      broadcastUiState();
      break;
    }

    case 'sync_status': {
      uiState.pausedByPlan = msg.paused_by_plan === true;
      uiState.syncStatus = {
        phase: msg.phase,
        done: msg.done,
        total: msg.total,
        bookmarkCount: msg.bookmark_count,
        folderCount: msg.folder_count,
        remoteBookmarkCount: msg.remote_bookmark_count,
        reconcileState: msg.reconcile_state,
        diffCount: msg.diff_count,
        lastSyncAt: msg.last_sync_at,
      };
      if (typeof msg.last_sync_at === 'number' && msg.last_sync_at > 0) {
        uiState.lastSyncAt = msg.last_sync_at;
      }
      if (msg.phase === 'held') {
        uiState.connectionState = 'held';
      } else if (authenticated && uiState.connectionState === 'held') {
        uiState.connectionState = 'online';
        uiState.holdInfo = null;
      }
      broadcastUiState();
      break;
    }

    case 'pong':
      break;

    case 'error': {
      uiState.lastError = msg.message;
      broadcastUiState();
      break;
    }
  }
}

// =========================================================================
// 本地书签事件监听 → 防回声过滤 → 发往桌面端或入离线队列
// =========================================================================

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function onLocalCreated(id: string, node: any, importing: boolean): Promise<void> {
  if (node?.type === 'separator' || node?.unmodifiable === 'managed') return;
  const parentId = String(node.parentId ?? '');
  const roots = await resolveRoots();
  const ctx = await resolveNodeParentContext(parentId, roots);
  if (ctx.ignored) return;

  const isFolder = !node.url;
  const op: WireOp = {
    op_id: makeOpId(),
    ts: Date.now(),
    op_type: 'create',
    native_id: id,
    gid: null,
    kind: isFolder ? 'folder' : 'bookmark',
    parent_native_id: ctx.parentNativeId,
    parent_gid: null,
    root_key: ctx.rootKey,
    index: typeof node.index === 'number' ? node.index : 0,
    title: node.title ?? '',
    url: isFolder ? null : (node.url ?? null),
    in_import_batch: importing,
  };
  await dispatchOrEnqueueOp(op);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function onLocalChanged(id: string, info: any): Promise<void> {
  const ctx = await resolveNodeParentContext(id, await resolveRoots());
  if (ctx.ignored) return;
  const op: WireOp = {
    op_id: makeOpId(),
    ts: Date.now(),
    op_type: 'update',
    native_id: id,
    gid: null,
    kind: null,
    parent_native_id: null,
    parent_gid: null,
    root_key: null,
    index: null,
    title: info.title ?? null,
    url: info.url ?? null,
  };
  await dispatchOrEnqueueOp(op);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function onLocalMoved(id: string, info: any): Promise<void> {
  if (TARGET_BROWSER === 'firefox') {
    try {
      const nodes = await extApi.bookmarks.get(id);
      if (nodes?.[0]?.type === 'separator' || nodes?.[0]?.unmodifiable === 'managed') return;
    } catch {
      // ignore lookup race
    }
  }
  const parentId = String(info.parentId ?? '');
  const roots = await resolveRoots();
  const ctx = await resolveNodeParentContext(parentId, roots);
  const old = info.oldParentId != null
    ? await resolveNodeParentContext(String(info.oldParentId), roots) : ctx;
  if (ctx.ignored || old.ignored) {
    // 节点从同步目录移入排除根目录（如 Opera 删除时移入内置回收站，或移入移动设备书签）：
    // 上报标准实时 remove 操作（仅携带原同步目录内的节点 ID，不泄露排除目录 ID），
    // 确保单条/深层删除与 FR-09 大批删除守卫和标准 Chromium 一致。
    if (!old.ignored && ctx.ignored) {
      const oldParentId = String(info.oldParentId ?? '');
      const op: WireOp = {
        op_id: makeOpId(),
        ts: Date.now(),
        op_type: 'remove',
        native_id: id,
        gid: null,
        kind: null,
        parent_native_id: oldParentId || null,
        parent_gid: null,
        root_key: null,
        index: null,
        title: null,
        url: null,
      };
      await dispatchOrEnqueueOp(op);
      return;
    }
    // 节点从排除目录移回同步目录（如从回收站恢复或移动书签拖回书签栏）：触发对账导入整棵子树
    if (old.ignored && !ctx.ignored && authenticated) {
      await sendFullTreeChunks('reconcile').catch(() => {});
    }
    return;
  }

  const op: WireOp = {
    op_id: makeOpId(),
    ts: Date.now(),
    op_type: 'move',
    native_id: id,
    gid: null,
    kind: null,
    parent_native_id: ctx.parentNativeId,
    parent_gid: null,
    root_key: ctx.rootKey,
    index: typeof info.index === 'number' ? info.index : 0,
    title: null,
    url: null,
  };
  await dispatchOrEnqueueOp(op);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function onLocalRemoved(id: string, info: any): Promise<void> {
  const parentId = String(info?.parentId ?? info?.node?.parentId ?? '');
  if (!parentId || info?.node?.type === 'separator' || info?.node?.unmodifiable === 'managed') return;
  const ctx = await resolveNodeParentContext(parentId, await resolveRoots());
  if (ctx.ignored) return;

  const op: WireOp = {
    op_id: makeOpId(),
    ts: Date.now(),
    op_type: 'remove',
    native_id: id,
    gid: null,
    kind: null,
    parent_native_id: parentId || null,
    parent_gid: null,
    root_key: null,
    index: null,
    title: null,
    url: null,
  };
  await dispatchOrEnqueueOp(op);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function onLocalReordered(parentId: string, info: any): Promise<void> {
  const roots = await resolveRoots();
  const ctx = await resolveNodeParentContext(parentId, roots);
  if (ctx.ignored) return;

  const op: WireOp = {
    op_id: makeOpId(),
    ts: Date.now(),
    op_type: 'reorder',
    native_id: null,
    gid: null,
    kind: null,
    parent_native_id: ctx.parentNativeId,
    parent_gid: null,
    root_key: ctx.rootKey,
    index: null,
    title: null,
    url: null,
    child_native_ids: (info?.childIds ?? []).map(String),
  };
  await dispatchOrEnqueueOp(op);
}

// =========================================================================
// 接收桌面端下发的 op → 登记回声指纹 → 写入浏览器 → 回报 ack
// =========================================================================

async function applyIncomingOp(op: WireOp, expected?: string): Promise<void> {
  let cancelEcho: (() => void) | undefined;
  try {
    let newNativeId: string | null = op.native_id;

    if (op.op_type === 'create') {
      const targetParentId = await resolveWriteParentId(
        op.parent_native_id,
        (op.root_key ?? 'other') as RootKey,
        (pid, title) => echoGuard.register({ event: 'create', parentId: pid, title })
      );

      // FR-05 同目录、同标题和同规范网址复用映射，写入仍保留原始 URL
      const existingChildren = await extApi.bookmarks.getChildren(targetParentId);
      const targetKey = op.url ? bookmarkUrlKey(op.url) : null;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const dup = existingChildren.find((ch: any) => {
        if (op.kind === 'folder') {
          return !ch.url && ch.title === (op.title ?? '');
        }
        return ch.url && op.url && ch.title === (op.title ?? '')
          && bookmarkUrlKey(ch.url) === targetKey;
      });

      if (dup) {
        newNativeId = String(dup.id);
      } else {
        const insertIdx = await computeBrowserInsertIndex(targetParentId, op.index);
        const trimmedUrl = typeof op.url === 'string' ? op.url.trim() : '';
        cancelEcho = echoGuard.register({
          event: 'create',
          parentId: targetParentId,
          title: op.title ?? '',
          url: op.kind === 'bookmark' ? (trimmedUrl || undefined) : undefined,
        });
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const payload: any = {
          parentId: targetParentId,
          title: op.title ?? '',
        };
        if (op.kind === 'bookmark' && trimmedUrl) payload.url = trimmedUrl;
        if (typeof insertIdx === 'number') payload.index = insertIdx;
        const created = await extApi.bookmarks.create(payload);
        newNativeId = String(created.id);
      }
    } else if (op.op_type === 'update') {
      if (!op.native_id) throw new Error('缺少目标 native_id');
      const trimmedUrl = op.kind !== 'folder' && typeof op.url === 'string' ? op.url.trim() : '';
      cancelEcho = echoGuard.register({
        event: 'update',
        nativeId: op.native_id,
        title: op.title ?? undefined,
        url: trimmedUrl || undefined,
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const changes: any = {};
      if (op.title !== null) changes.title = op.title;
      if (op.kind !== 'folder' && trimmedUrl) changes.url = trimmedUrl;
      await extApi.bookmarks.update(op.native_id, changes);
    } else if (op.op_type === 'move') {
      if (!op.native_id) throw new Error('缺少目标 native_id');
      const targetParentId = await resolveWriteParentId(
        op.parent_native_id,
        (op.root_key ?? 'other') as RootKey,
        (pid, title) => echoGuard.register({ event: 'create', parentId: pid, title })
      );
      const insertIdx = await computeBrowserInsertIndex(targetParentId, op.index, op.native_id);
      cancelEcho = echoGuard.register({
        event: 'move',
        nativeId: op.native_id,
        parentId: targetParentId,
      });
      await extApi.bookmarks.move(op.native_id, {
        parentId: targetParentId,
        index: insertIdx,
      });
    } else if (op.op_type === 'remove') {
      const id = op.native_id;
      if (!id || (op.gid === null && !expected)) throw new Error('Missing verified removal target');
      const isOpera = uiState.browserKind === 'opera' || identity.browserKind === 'opera';
      await removeChecked(id, expected, exportWireTree, () => extApi.bookmarks.getTree(), async () => {
        const cancelRemoveEcho = echoGuard.register({ event: 'remove', nativeId: id });
        // Opera 首次 removeTree 会先移入内置回收站并触发 onMoved，二次调用才会永久清除
        const cancelTrashMoveEcho = isOpera
          ? echoGuard.register({ event: 'move', nativeId: id })
          : undefined;
        try {
          await extApi.bookmarks.removeTree(id);
          if (isOpera) {
            const remaining = await extApi.bookmarks.get(id).catch(() => null);
            const remParent = remaining?.[0]?.parentId;
            if (remParent) {
              const remCtx = await resolveNodeParentContext(String(remParent), await resolveRoots());
              if (remCtx.ignored) {
                await extApi.bookmarks.removeTree(id);
              }
            }
          }
        } catch (error) {
          cancelRemoveEcho();
          cancelTrashMoveEcho?.();
          throw error;
        }
      });
    } else {
      throw new Error('Unsupported bookmark operation');
    }

    cancelEcho = undefined;
    recordSucceededIncomingOp(op.op_id, newNativeId);
    uiState.lastSyncAt = Date.now();
    transport.send({
      type: 'ack',
      v: PROTOCOL_VERSION,
      op_id: op.op_id,
      ok: true,
      new_native_id: newNativeId,
      error: null,
    });
    broadcastUiState();
  } catch (e) {
    cancelEcho?.();
    const rawMsg = e instanceof Error ? e.message : String(e);
    const detail = /invalid url/i.test(rawMsg) && op.url
      ? `部分收藏的网址格式不受该浏览器支持（Invalid URL: ${op.url.slice(0, 120)}）`
      : rawMsg;
    transport.send({
      type: 'ack',
      v: PROTOCOL_VERSION,
      op_id: op.op_id,
      ok: false,
      new_native_id: null,
      error: detail,
    });
  }
}

// =========================================================================
// 离线待发队列（上限 10000 条）& 分块树上报 & 每 10 分钟树哈希
// =========================================================================

let pendingWrites = Promise.resolve();
function withPendingQueue(task: () => Promise<void>): Promise<void> {
  const result = pendingWrites.then(task);
  pendingWrites = result.catch(() => {});
  return result;
}

function dispatchOrEnqueueOp(op: WireOp): Promise<void> {
  return withPendingQueue(() => appendOrSend(op));
}

async function appendOrSend(op: WireOp): Promise<void> {
  const data = await extApi.storage.local.get([STORAGE_KEYS.pendingQueue, STORAGE_KEYS.restricted]);
  if (data[STORAGE_KEYS.restricted]) return;
  const queue: WireOp[] = Array.isArray(data[STORAGE_KEYS.pendingQueue]) ? data[STORAGE_KEYS.pendingQueue] : [];
  if (authenticated && !flushingPendingQueue && queue.length === 0 && transport.send({ type: 'op', v: PROTOCOL_VERSION, op })) {
    uiState.pendingCount = 0;
    return;
  }
  if (queue.length >= MAX_PENDING_QUEUE) {
    // FR-06 第 5 条：超过 10000 条清空队列并标记需要完整比对
    await extApi.storage.local.set({
      [STORAGE_KEYS.pendingQueue]: [],
      [STORAGE_KEYS.needsReconcile]: true,
    }).catch(() => {});
    uiState.pendingCount = 0;
  } else {
    queue.push(op);
    try {
      await extApi.storage.local.set({ [STORAGE_KEYS.pendingQueue]: queue });
      uiState.pendingCount = queue.length;
    } catch {
      // 存储配额超限等写盘失败时清空离线队列并降级为重连全量对账，不丢最终一致性
      await extApi.storage.local.set({
        [STORAGE_KEYS.pendingQueue]: [],
        [STORAGE_KEYS.needsReconcile]: true,
      }).catch(() => {});
      uiState.pendingCount = 0;
    }
  }
  broadcastUiState();
}

async function removePendingOp(opId: string): Promise<void> {
  const data = await extApi.storage.local.get([STORAGE_KEYS.pendingQueue]);
  const queue: WireOp[] = data[STORAGE_KEYS.pendingQueue] ?? [];
  const filtered = queue.filter((o) => o.op_id !== opId);
  if (filtered.length !== queue.length) {
    await extApi.storage.local.set({ [STORAGE_KEYS.pendingQueue]: filtered });
    uiState.pendingCount = filtered.length;
  }
}

async function flushPendingQueue(): Promise<void> {
  const data = await extApi.storage.local.get([STORAGE_KEYS.pendingQueue]);
  const queue: WireOp[] = data[STORAGE_KEYS.pendingQueue] ?? [];
  for (const op of queue) {
    if (!transport.send({ type: 'op', v: PROTOCOL_VERSION, op })) {
      break;
    }
  }
  uiState.pendingCount = queue.length;
  broadcastUiState();
}

async function sendFullTreeChunks(
  purpose: 'reconcile' | 'consistency_check' | 'daily_consistency_check' | 'initial_merge',
  sessionId?: string
): Promise<void> {
  if (!authenticated) return;
  const nodes: WireTreeNode[] = await exportWireTree();
  const totalChunks = Math.max(1, Math.ceil(nodes.length / TREE_CHUNK_SIZE));
  const sid = sessionId ?? `tree-${Date.now()}`;

  for (let i = 0; i < totalChunks; i++) {
    const slice = nodes.slice(i * TREE_CHUNK_SIZE, (i + 1) * TREE_CHUNK_SIZE);
    const ok = transport.send({
      type: 'tree_chunk',
      v: PROTOCOL_VERSION,
      sync_session_id: sid,
      chunk_index: i,
      total_chunks: totalChunks,
      purpose,
      nodes: slice,
    });
    if (!ok) {
      await extApi.storage.local.set({ [STORAGE_KEYS.needsReconcile]: true }).catch(() => {});
      return;
    }
  }
  await extApi.storage.local.set({ [STORAGE_KEYS.needsReconcile]: false }).catch(() => {});
}

async function reportTreeHash(): Promise<void> {
  const nodes = await exportWireTree();
  const hash = await treeDigest(nodes);
  transport.send({
    type: 'tree_hash',
    v: PROTOCOL_VERSION,
    hash,
    node_count: nodes.length,
  });
}

// 启动初始化
setupAlarms();
void connectDesktop();
