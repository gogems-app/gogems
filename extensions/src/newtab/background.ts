import {
  detectBrowserIdentity,
  extApi,
  formatBrowserDisplayName,
  TARGET_BROWSER,
} from '../shared/adapter';
import {
  PROTOCOL_VERSION,
  type CachedTopSite,
  type NewtabUiState,
  type OpenUrlCandidateWire,
  type PopupSearchItem,
  type ServerMessage,
} from '../shared/protocol';
import { DesktopTransport } from '../shared/transport';

const STORAGE_KEYS = {
  token: 'gogems_newtab_token',
  endpointId: 'gogems_newtab_endpoint_id',
  browserKind: 'gogems_newtab_browser_kind',
  browserName: 'gogems_newtab_browser_name',
  topSitesCache: 'gogems_newtab_top_sites',
  displayCount: 'gogems_newtab_display_count',
  reuseOpenTab: 'gogems_newtab_reuse_open_tab',
  language: 'gogems_newtab_language',
} as const;

const identity = detectBrowserIdentity();
let authenticated = false;
let preserveAuthErrorOnClose = false;

const pendingSearchReqs = new Map<string, (items: PopupSearchItem[]) => void>();
const pendingOpenReqs = new Map<
  string,
  (res: { handled: boolean; switched: boolean; incognitoGuard?: boolean; error?: string }) => void
>();
const pendingProbeReqs = new Map<string, (matchedIds: string[]) => void>();

let uiState: NewtabUiState = {
  connectionState: 'disconnected',
  paired: false,
  endpointId: null,
  verifyCode: null,
  lastError: null,
  browserKind: identity.browserKind,
  browserName: identity.browserName,
  target: TARGET_BROWSER,
  topSites: [],
  displayCount: 16,
  reuseOpenTab: true,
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

function broadcastUiState(): void {
  try {
    extApi.runtime.sendMessage({ type: 'newtab_state_updated', state: uiState }).catch?.(() => {});
  } catch {
    // 当前无打开的新标签页时忽略
  }
}

async function loadCachedState(): Promise<void> {
  const data = await extApi.storage.local.get([
    STORAGE_KEYS.token,
    STORAGE_KEYS.endpointId,
    STORAGE_KEYS.browserKind,
    STORAGE_KEYS.browserName,
    STORAGE_KEYS.topSitesCache,
    STORAGE_KEYS.displayCount,
    STORAGE_KEYS.reuseOpenTab,
  ]);
  uiState.paired = Boolean(data[STORAGE_KEYS.token]);
  uiState.endpointId = data[STORAGE_KEYS.endpointId] ?? null;
  if (typeof data[STORAGE_KEYS.browserKind] === 'string' && data[STORAGE_KEYS.browserKind]) {
    uiState.browserKind = data[STORAGE_KEYS.browserKind];
  }
  if (typeof data[STORAGE_KEYS.browserName] === 'string' && data[STORAGE_KEYS.browserName]) {
    uiState.browserName = data[STORAGE_KEYS.browserName];
  }
  if (Array.isArray(data[STORAGE_KEYS.topSitesCache])) {
    uiState.topSites = data[STORAGE_KEYS.topSitesCache];
  }
  if (typeof data[STORAGE_KEYS.displayCount] === 'number') {
    uiState.displayCount = data[STORAGE_KEYS.displayCount];
  }
  if (typeof data[STORAGE_KEYS.reuseOpenTab] === 'boolean') {
    uiState.reuseOpenTab = data[STORAGE_KEYS.reuseOpenTab];
  }
}

async function applyVerifiedNewtabBrowser(
  browserKind?: string | null,
  browserName?: string | null
): Promise<void> {
  const nextKind = browserKind?.trim().toLowerCase() || uiState.browserKind || identity.browserKind;
  const nextName = formatBrowserDisplayName(
    nextKind,
    browserName || uiState.browserName || identity.browserName,
    uiState.language
  );
  uiState.browserKind = nextKind;
  uiState.browserName = nextName;
  await extApi.storage.local.set({
    [STORAGE_KEYS.browserKind]: nextKind,
    [STORAGE_KEYS.browserName]: nextName,
  });
}

async function unpairLocal(preservedReason?: string | null): Promise<void> {
  preserveAuthErrorOnClose = Boolean(preservedReason);
  authenticated = false;
  uiState.paired = false;
  uiState.endpointId = null;
  uiState.verifyCode = null;
  uiState.connectionState = 'disconnected';
  uiState.lastError = preservedReason ?? null;
  transport.disconnect();
  await extApi.storage.local.remove([STORAGE_KEYS.token, STORAGE_KEYS.endpointId]);
  broadcastUiState();
}

async function connectDesktop(): Promise<void> {
  await loadCachedState();
  preserveAuthErrorOnClose = false;
  uiState.connectionState = 'connecting';
  uiState.lastError = null;
  broadcastUiState();
  await transport.connect();
}

async function handleTransportOpen(): Promise<void> {
  const data = await extApi.storage.local.get([STORAGE_KEYS.token]);
  const token: string | null = data[STORAGE_KEYS.token] ?? null;
  if (token) {
    transport.send({
      type: 'auth',
      v: PROTOCOL_VERSION,
      token,
      extension_version: extApi.runtime.getManifest().version,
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
      browser_name: `${identity.browserName} 新标签页`,
      browser_version: identity.browserVersion,
      extension_role: 'newtab',
      verify_code: '',
    });
  }
}

async function handleServerMessage(msg: ServerMessage): Promise<void> {
  switch (msg.type) {
    case 'pair_pending': {
      uiState.connectionState = 'pairing';
      uiState.lastError = null;
      await applyVerifiedNewtabBrowser(msg.browser_kind, msg.browser_name);
      broadcastUiState();
      break;
    }

    case 'pair_result': {
      await applyVerifiedNewtabBrowser(msg.browser_kind, msg.browser_name);
      if (msg.approved && msg.token && msg.endpoint_id) {
        await extApi.storage.local.set({
          [STORAGE_KEYS.token]: msg.token,
          [STORAGE_KEYS.endpointId]: msg.endpoint_id,
        });
        uiState.paired = true;
        uiState.endpointId = msg.endpoint_id;
        uiState.verifyCode = null;
        uiState.lastError = null;
        broadcastUiState();
        transport.disconnect();
        await connectDesktop();
      } else {
        uiState.connectionState = 'rejected';
        uiState.lastError = msg.reason ?? '关联请求被拒绝';
        broadcastUiState();
      }
      break;
    }

    case 'auth_result': {
      if (msg.ok) {
        authenticated = true;
        uiState.paired = true;
        uiState.endpointId = msg.endpoint_id;
        uiState.connectionState = 'online';
        uiState.lastError = null;
        if (typeof msg.language === 'string' && msg.language) {
          uiState.language = msg.language;
          await extApi.storage.local.set({ [STORAGE_KEYS.language]: msg.language });
        }
        await applyVerifiedNewtabBrowser(msg.browser_kind, msg.display_name);
        if (typeof msg.reuse_open_tab === 'boolean') {
          uiState.reuseOpenTab = msg.reuse_open_tab;
          await extApi.storage.local.set({ [STORAGE_KEYS.reuseOpenTab]: msg.reuse_open_tab });
        }
        broadcastUiState();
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

    case 'top_sites': {
      const list: CachedTopSite[] = msg.items ?? [];
      uiState.topSites = list;
      uiState.displayCount = msg.display_count || 16;
      if (typeof msg.reuse_open_tab === 'boolean') {
        uiState.reuseOpenTab = msg.reuse_open_tab;
      }
      if (typeof msg.language === 'string' && msg.language) {
        uiState.language = msg.language;
      }
      await extApi.storage.local.set({
        [STORAGE_KEYS.topSitesCache]: list,
        [STORAGE_KEYS.displayCount]: uiState.displayCount,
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
      await extApi.storage.local.set({
        [STORAGE_KEYS.reuseOpenTab]: uiState.reuseOpenTab,
        ...(uiState.language ? { [STORAGE_KEYS.language]: uiState.language } : {}),
      });
      broadcastUiState();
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
      const cb = pendingOpenReqs.get(msg.req_id);
      if (cb) {
        pendingOpenReqs.delete(msg.req_id);
        cb({
          handled: Boolean(msg.handled),
          switched: Boolean(msg.switched),
          incognitoGuard: Boolean(msg.incognito_guard),
          error: msg.error,
        });
      }
      break;
    }

    case 'check_open_urls_proxy_result': {
      const cb = pendingProbeReqs.get(msg.req_id);
      if (cb) {
        pendingProbeReqs.delete(msg.req_id);
        cb(Array.isArray(msg.matched_ids) ? msg.matched_ids : []);
      }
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

async function handleSearch(
  query: string
): Promise<{ online: boolean; status: 'ok' | 'offline' | 'timeout' | 'error'; items: PopupSearchItem[] }> {
  const q = query.trim();
  if (!q) return { online: authenticated, status: authenticated ? 'ok' : 'offline', items: [] };
  if (!authenticated || !transport.isConnected()) {
    return { online: false, status: 'offline', items: [] };
  }
  const reqId = `nt-srch-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingSearchReqs.delete(reqId);
      resolve({ online: authenticated, status: 'timeout', items: [] });
    }, 1500);
    pendingSearchReqs.set(reqId, (items) => {
      clearTimeout(timer);
      resolve({ online: true, status: 'ok', items });
    });
    const sent = transport.send({ type: 'search', v: PROTOCOL_VERSION, req_id: reqId, query: q });
    if (!sent) {
      clearTimeout(timer);
      pendingSearchReqs.delete(reqId);
      resolve({ online: false, status: 'offline', items: [] });
    }
  });
}

async function handleDelegateOpen(payload: {
  url: string;
  bookmarkGid?: string | null;
  targetEndpointId?: string | null;
  userExplicitTarget?: boolean;
  forceNewTab?: boolean;
  incognito?: boolean;
  incognitoOverride?: boolean | null;
  bypassPausedGuard?: boolean;
  sourceTabId?: number | null;
}): Promise<{ handled: boolean; switched: boolean; incognitoGuard?: boolean; error?: string }> {
  if (!payload.url) {
    return { handled: false, switched: false };
  }
  if (!authenticated || !transport.isConnected()) {
    if (payload.incognito) {
      try {
        await extApi.windows.create({ url: payload.url, incognito: true });
        return { handled: true, switched: false };
      } catch (e) {
        return {
          handled: false,
          switched: false,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    }
    return { handled: false, switched: false, error: 'offline' };
  }
  // 强制在本浏览器新开且未指定跨浏览器目标与无痕时，仅上报 opened 记录，交由新标签页自行开新页
  if (payload.forceNewTab && !payload.targetEndpointId && !payload.incognito && payload.incognitoOverride !== true) {
    transport.send({
      type: 'opened',
      v: PROTOCOL_VERSION,
      url: payload.url,
      via: 'newtab',
    });
    return { handled: false, switched: false };
  }

  const reqId = `nt-open-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const timeoutMs = payload.incognito ? 2500 : 1800;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingOpenReqs.delete(reqId);
      resolve({ handled: false, switched: false, error: 'timeout' });
    }, timeoutMs);
    pendingOpenReqs.set(reqId, (res) => {
      clearTimeout(timer);
      resolve(res);
    });
    const sent = transport.send({
      type: 'open_in_target',
      v: PROTOCOL_VERSION,
      req_id: reqId,
      url: payload.url,
      bookmark_gid: payload.bookmarkGid ?? null,
      target_endpoint_id: payload.targetEndpointId ?? null,
      user_explicit_target: Boolean(payload.userExplicitTarget),
      via: 'newtab',
      force_new_tab: Boolean(payload.forceNewTab),
      incognito: Boolean(payload.incognito),
      incognito_override: payload.incognitoOverride ?? null,
      bypass_paused_guard: Boolean(payload.bypassPausedGuard),
      source_tab_id: typeof payload.sourceTabId === 'number' ? payload.sourceTabId : null,
    });
    if (!sent) {
      clearTimeout(timer);
      pendingOpenReqs.delete(reqId);
      resolve({ handled: false, switched: false, error: 'offline' });
    }
  });
}

async function handleSearchWeb(query: string): Promise<{ ok: boolean }> {
  const q = query.trim();
  if (!q || !authenticated || !transport.isConnected()) {
    return { ok: false };
  }
  const reqId = `nt-web-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingOpenReqs.delete(reqId);
      resolve({ ok: false });
    }, 1500);
    pendingOpenReqs.set(reqId, (res) => {
      clearTimeout(timer);
      resolve({ ok: Boolean(res.handled) });
    });
    transport.send({
      type: 'search_web_in_target',
      v: PROTOCOL_VERSION,
      req_id: reqId,
      query: q,
    });
  });
}

async function handleProbeOpenUrls(candidates: OpenUrlCandidateWire[]): Promise<string[]> {
  if (!authenticated || !transport.isConnected() || !uiState.reuseOpenTab || candidates.length === 0) {
    return [];
  }
  const reqId = `nt-chk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingProbeReqs.delete(reqId);
      resolve([]);
    }, 350);
    pendingProbeReqs.set(reqId, (matchedIds) => {
      clearTimeout(timer);
      resolve(matchedIds);
    });
    transport.send({
      type: 'check_open_urls_proxy',
      v: PROTOCOL_VERSION,
      req_id: reqId,
      candidates: candidates.slice(0, 20),
    });
  });
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
extApi.runtime.onMessage.addListener((msg: any, _sender: any, sendResponse: (r: any) => void) => {
  if (msg?.type === 'newtab_get_state') {
    void loadCachedState().then(() => {
      if (
        !transport.isConnected() &&
        (uiState.connectionState === 'disconnected' || uiState.connectionState === 'rejected')
      ) {
        void connectDesktop();
      }
      sendResponse(uiState);
    });
    return true;
  }
  if (msg?.type === 'newtab_reconnect') {
    transport.disconnect();
    void connectDesktop().then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'newtab_unpair') {
    void unpairLocal().then(() => connectDesktop()).then(() => sendResponse(uiState));
    return true;
  }
  if (msg?.type === 'newtab_search') {
    void handleSearch(String(msg.query ?? '')).then((res) => sendResponse(res));
    return true;
  }
  if (msg?.type === 'newtab_search_web') {
    void handleSearchWeb(String(msg.query ?? '')).then((res) => sendResponse(res));
    return true;
  }
  if (msg?.type === 'newtab_open_url') {
    void handleDelegateOpen({
      url: String(msg.url ?? ''),
      bookmarkGid: msg.bookmark_gid ? String(msg.bookmark_gid) : null,
      targetEndpointId: msg.target_endpoint_id ? String(msg.target_endpoint_id) : null,
      userExplicitTarget: Boolean(msg.user_explicit_target),
      forceNewTab: Boolean(msg.force_new_tab),
      incognito: Boolean(msg.incognito),
      incognitoOverride: typeof msg.incognito_override === 'boolean' ? msg.incognito_override : null,
      bypassPausedGuard: Boolean(msg.bypass_paused_guard),
      sourceTabId: typeof msg.source_tab_id === 'number' ? msg.source_tab_id : null,
    }).then((res) => sendResponse(res));
    return true;
  }
  if (msg?.type === 'newtab_record_open') {
    if (authenticated && msg.url) {
      transport.send({
        type: 'opened',
        v: PROTOCOL_VERSION,
        url: String(msg.url),
        via: 'newtab',
      });
    }
    sendResponse({ ok: true });
    return false;
  }
  if (msg?.type === 'newtab_check_open_urls') {
    const list: OpenUrlCandidateWire[] = Array.isArray(msg.candidates) ? msg.candidates : [];
    void handleProbeOpenUrls(list).then((matchedIds) => sendResponse({ matchedIds }));
    return true;
  }
  return false;
});

void connectDesktop();
