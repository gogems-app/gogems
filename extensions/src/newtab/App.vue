<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { canUninstallSelf, extApi, uninstallSelfExtension } from '../shared/adapter';
import { applyExtLanguage, currentLang, t, tf } from '../shared/i18n';
import type { CachedTopSite, NewtabUiState, PopupSearchItem } from '../shared/protocol';
import { classifyMatchMode } from '../shared/tabMatch';

const CACHE_KEYS = {
  topSites: 'gogems_newtab_top_sites',
  displayCount: 'gogems_newtab_display_count',
  reuseOpenTab: 'gogems_newtab_reuse_open_tab',
  language: 'gogems_newtab_language',
  token: 'gogems_newtab_token',
} as const;

const state = ref<NewtabUiState>({
  connectionState: 'connecting',
  paired: false,
  endpointId: null,
  verifyCode: null,
  lastError: null,
  browserName: '浏览器',
  target: 'chrome',
  topSites: [],
  displayCount: 16,
  reuseOpenTab: true,
});

const cacheLoaded = ref(false);
const query = ref('');
const searchResults = ref<PopupSearchItem[]>([]);
const searchOnline = ref(true);
const searchStatus = ref<'idle' | 'ok' | 'offline' | 'timeout' | 'error'>('idle');
const selectedIndex = ref(0);
const searchInputRef = ref<HTMLInputElement | null>(null);
const openSiteIds = ref<Set<string>>(new Set());
const openSearchGids = ref<Set<string>>(new Set());
const brokenFavicons = ref<Set<string>>(new Set());
let searchGeneration = 0;
const searchLoading = ref(false);
const isSearchComposing = ref(false);
const searchWrapRef = ref<HTMLElement | null>(null);
const toastMessage = ref<string | null>(null);
let toastTimer: ReturnType<typeof setTimeout> | null = null;
let pendingNewtabEnter: { query: string; metaOrCtrl: boolean; alt: boolean; shift: boolean } | null = null;

function showToast(msg: string) {
  toastMessage.value = msg;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMessage.value = null;
  }, 3600);
}

const visibleSites = computed<CachedTopSite[]>(() =>
  state.value.topSites.slice(0, state.value.displayCount || 16)
);
const isSearching = computed(() => query.value.trim().length > 0);
const isOnline = computed(() => state.value.connectionState === 'online');
const isConnectingOrPairing = computed(
  () => state.value.connectionState === 'connecting' || state.value.connectionState === 'pairing'
);
const selectedSearchItem = computed<PopupSearchItem | null>(() =>
  selectedIndex.value < searchResults.value.length ? searchResults.value[selectedIndex.value] ?? null : null
);
const canSelfUninstall = canUninstallSelf();

function handleUninstallSelf() {
  void uninstallSelfExtension();
}

// 首屏 ≤ 100ms 关键路径：直接从 storage.local 秒读缓存，不等待 Service Worker 唤醒
void (async () => {
  try {
    const data = await extApi.storage.local.get([
      CACHE_KEYS.topSites,
      CACHE_KEYS.displayCount,
      CACHE_KEYS.reuseOpenTab,
      CACHE_KEYS.language,
      CACHE_KEYS.token,
    ]);
    if (Array.isArray(data[CACHE_KEYS.topSites])) {
      state.value.topSites = data[CACHE_KEYS.topSites];
    }
    if (typeof data[CACHE_KEYS.displayCount] === 'number') {
      state.value.displayCount = data[CACHE_KEYS.displayCount];
    }
    if (typeof data[CACHE_KEYS.reuseOpenTab] === 'boolean') {
      state.value.reuseOpenTab = data[CACHE_KEYS.reuseOpenTab];
    }
    if (typeof data[CACHE_KEYS.language] === 'string' && data[CACHE_KEYS.language]) {
      applyExtLanguage(data[CACHE_KEYS.language]);
    }
    if (data[CACHE_KEYS.token]) {
      state.value.paired = true;
    }
  } catch {
    // ignore
  } finally {
    cacheLoaded.value = true;
  }
})();

function isSafeWebUrl(raw: string | null | undefined): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

function faviconFor(url: string): string {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? `${u.origin}/favicon.ico` : '';
  } catch {
    return '';
  }
}

function monogramFor(site: { title: string; url: string }): string {
  const t = (site.title || '').trim();
  if (t) return t.slice(0, 1).toUpperCase();
  try {
    return new URL(site.url).hostname.replace(/^www\./, '').slice(0, 1).toUpperCase();
  } catch {
    return 'G';
  }
}

function shortDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

function looksLikeDirectUrl(raw: string): string | null {
  const s = raw.trim();
  if (!s || /\s/.test(s)) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(s)) {
    return `https://${s}`;
  }
  return null;
}

async function getOwnTabId(): Promise<number | null> {
  try {
    // chrome.tabs.getCurrent() 无需 tabs 权限，只返回当前新标签页自己的 tabId
    const cur = await extApi.tabs?.getCurrent?.();
    return typeof cur?.id === 'number' ? cur.id : null;
  } catch {
    return null;
  }
}

async function probeOpenTopSites() {
  if (!isOnline.value || !state.value.reuseOpenTab || visibleSites.value.length === 0) {
    openSiteIds.value = new Set();
    return;
  }
  try {
    const candidates = visibleSites.value
      .filter((s) => !s.effective_incognito)
      .slice(0, 20)
      .map((s) => ({
        id: s.id,
        url: s.url,
        match_mode: classifyMatchMode(s.url),
      }));
    if (candidates.length === 0) {
      openSiteIds.value = new Set();
      return;
    }
    const res = await extApi.runtime.sendMessage({
      type: 'newtab_check_open_urls',
      candidates,
    });
    openSiteIds.value = new Set(Array.isArray(res?.matchedIds) ? res.matchedIds : []);
  } catch {
    openSiteIds.value = new Set();
  }
}

async function probeOpenSearchResults() {
  if (!isOnline.value || !state.value.reuseOpenTab || searchResults.value.length === 0) {
    openSearchGids.value = new Set();
    return;
  }
  try {
    const candidates = searchResults.value
      .filter((it) => Boolean(it.url) && !it.effective_incognito)
      .slice(0, 20)
      .map((it) => ({
        id: it.gid,
        url: String(it.url),
        match_mode: classifyMatchMode(String(it.url)),
      }));
    if (candidates.length === 0) {
      openSearchGids.value = new Set();
      return;
    }
    const res = await extApi.runtime.sendMessage({
      type: 'newtab_check_open_urls',
      candidates,
    });
    openSearchGids.value = new Set(Array.isArray(res?.matchedIds) ? res.matchedIds : []);
  } catch {
    openSearchGids.value = new Set();
  }
}

/**
 * FR-28 v0.5.2 / FR-14 build 23 打开、去重与无痕隐私联动：
 * - ⇧+点击 / ⇧↩：单次无痕打开（绝不记录常用网站热度，跳过普通标签页查重）
 * - 默认无痕或免费版已暂停无痕规则：在线委托桌面端执行规则或弹出隐私安全拦截；离线绝不静默以普通窗口打开
 * - ⌥+点击 / ⌥↩：强制新开普通标签页，保留当前新标签页
 */
async function openTargetUrl(
  url: string,
  bookmarkGid?: string | null,
  forceNewTab = false,
  targetEndpointId?: string | null,
  incognito = false,
  ruleIncognito = false,
  rulePaused = false,
  userExplicitTarget = false
) {
  if (!url) return;
  if (!isSafeWebUrl(url)) {
    showToast(t('不支持打开此链接协议'));
    return;
  }

  // 免费版已暂停无痕规则绝不静默以普通窗口打开（按住 ⇧ 允许直接单次无痕打开）
  if (rulePaused && !incognito && !isOnline.value) {
    showToast(t('此网站已暂停默认无痕规则，请启动 Gogems 确认或按住 ⇧ 点击本次无痕打开'));
    return;
  }

  // 三态覆盖：⇧ 强制无痕；对活跃默认无痕条目按住 ⌥ 单次切回普通窗口（不覆盖免费版暂停安全拦截）
  const incognitoOverride: boolean | null = incognito
    ? true
    : (forceNewTab && ruleIncognito && !rulePaused ? false : null);
  const wantsIncognitoFlow = incognito || (ruleIncognito && incognitoOverride !== false) || rulePaused;

  if (forceNewTab && !targetEndpointId && !wantsIncognitoFlow) {
    void extApi.runtime.sendMessage({ type: 'newtab_record_open', url });
    window.open(url, '_blank', 'noopener');
    return;
  }

  if (isOnline.value || wantsIncognitoFlow) {
    // P0-01：处于 incognito_paused 且非用户显式选端时传 null，确保桌面端弹出隐私安全确认
    const effectiveTargetEp = rulePaused && !incognito && !userExplicitTarget ? null : (targetEndpointId ?? null);
    const sourceTabId = effectiveTargetEp || wantsIncognitoFlow || forceNewTab ? null : await getOwnTabId();
    try {
      const res = await extApi.runtime.sendMessage({
        type: 'newtab_open_url',
        url,
        bookmark_gid: bookmarkGid ?? null,
        target_endpoint_id: effectiveTargetEp,
        user_explicit_target: userExplicitTarget,
        force_new_tab: forceNewTab,
        incognito: incognito || (!isOnline.value && ruleIncognito && incognitoOverride !== false),
        incognito_override: incognitoOverride,
        bypass_paused_guard: Boolean(incognito),
        source_tab_id: sourceTabId,
      });
      if (res?.handled || res?.incognitoGuard) {
        return;
      }
      if (wantsIncognitoFlow) {
        if (!isOnline.value || res?.error === 'offline') {
          showToast(t('离线状态下无法在当前浏览器直接打开无痕窗口，请启动 Gogems 桌面端后重试'));
        } else if (res?.error === 'timeout') {
          showToast(t('打开结果尚未确认，请检查目标浏览器'));
        } else {
          showToast(t('目标浏览器无痕打开失败，请确认该浏览器支持无痕窗口后重试'));
        }
        return;
      }
    } catch {
      if (wantsIncognitoFlow) {
        showToast(t('无法在目标浏览器无痕打开，请重试'));
        return;
      }
      // 普通模式回退当前页原位跳转
    }
  }

  if (forceNewTab) {
    window.open(url, '_blank', 'noopener');
    return;
  }
  window.location.href = url;
}

async function searchWithDefaultEngine(qText: string) {
  const q = qText.trim();
  if (!q) return;
  const direct = looksLikeDirectUrl(q);
  if (direct) {
    await openTargetUrl(direct, null, false);
    return;
  }
  if (isOnline.value) {
    try {
      const res = await extApi.runtime.sendMessage({ type: 'newtab_search_web', query: q });
      if (res?.ok) return;
    } catch {
      // 在线委派失败时继续回退浏览器默认搜索
    }
  }
  try {
    if (extApi.search?.query) {
      await extApi.search.query({ text: q, disposition: 'CURRENT_TAB' });
      return;
    }
    if (typeof extApi.search?.search === 'function') {
      const tabId = await getOwnTabId();
      await extApi.search.search({ query: q, ...(tabId != null ? { tabId } : {}) });
      return;
    }
  } catch {
    // 回退搜索引擎网址
  }
  window.location.href = `https://www.google.com/search?q=${encodeURIComponent(q)}`;
}

async function runNewtabSearch(val: string) {
  const generation = ++searchGeneration;
  const q = val.trim();
  if (!q) {
    selectedIndex.value = 0;
    searchResults.value = [];
    openSearchGids.value = new Set();
    searchLoading.value = false;
    searchStatus.value = 'idle';
    pendingNewtabEnter = null;
    return;
  }
  searchLoading.value = true;
  try {
    const res = await extApi.runtime.sendMessage({ type: 'newtab_search', query: q, req_id: `newtab-${generation}` });
    if (generation !== searchGeneration) return;
    selectedIndex.value = 0;
    openSearchGids.value = new Set();
    const status: 'ok' | 'offline' | 'timeout' | 'error' =
      res?.status === 'ok' || res?.status === 'timeout' || res?.status === 'offline' || res?.status === 'error'
        ? res.status
        : (res?.online ? 'ok' : 'offline');
    searchStatus.value = status;
    searchOnline.value = Boolean(res?.online);
    searchResults.value = status === 'ok' && Array.isArray(res?.items) ? res.items.slice(0, 8) : [];
    void probeOpenSearchResults();
    if (pendingNewtabEnter && pendingNewtabEnter.query === q) {
      const pending = pendingNewtabEnter;
      pendingNewtabEnter = null;
      // P1-02：搜索超时/离线/异常时严禁把本地私密查询词静默提交到联网搜索引擎
      if (status === 'ok' && searchResults.value.length > 0) {
        executeNewtabEnter(pending.metaOrCtrl, pending.alt, pending.shift);
      }
    }
  } catch {
    if (generation !== searchGeneration) return;
    pendingNewtabEnter = null;
    searchStatus.value = 'error';
    searchOnline.value = false;
    searchResults.value = [];
  } finally {
    if (generation === searchGeneration) searchLoading.value = false;
  }
}

function onSearchCompositionEnd() {
  isSearchComposing.value = false;
  void runNewtabSearch(query.value);
}

watch(query, (val) => {
  if (isSearchComposing.value) return;
  pendingNewtabEnter = null;
  void runNewtabSearch(val);
}, { flush: 'sync' });

function executeNewtabEnter(metaOrCtrl: boolean, alt: boolean, shift = false) {
  if (selectedIndex.value < searchResults.value.length) {
    const hit = searchResults.value[selectedIndex.value];
    if (hit?.url) {
      const altNormalOverride = alt && !shift && Boolean(hit.effective_incognito) && !hit.incognito_paused;
      const targetEp =
        hit.incognito_paused && !shift
          ? null
          : metaOrCtrl || (!altNormalOverride && Boolean(hit.effective_incognito))
            ? (hit.effective_endpoint_id ?? null)
            : null;
      void openTargetUrl(
        hit.url,
        hit.gid,
        alt,
        targetEp,
        shift,
        Boolean(hit.effective_incognito),
        Boolean(hit.incognito_paused),
        false
      );
    }
  } else {
    void searchWithDefaultEngine(query.value);
  }
}

function handleShellMouseDown(e: MouseEvent) {
  if (!isSearching.value) return;
  if (searchWrapRef.value && e.target instanceof Node && searchWrapRef.value.contains(e.target)) {
    return;
  }
  query.value = '';
}

function handleSearchKeydown(e: KeyboardEvent) {
  if (e.isComposing || e.keyCode === 229 || isSearchComposing.value) return;
  const total = searchResults.value.length + 1; // 最后一项是默认搜索引擎搜索
  if (e.key === 'Escape') {
    pendingNewtabEnter = null;
    query.value = '';
    return;
  }
  if (!isSearching.value) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    pendingNewtabEnter = null;
    selectedIndex.value = Math.min(total - 1, selectedIndex.value + 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    pendingNewtabEnter = null;
    selectedIndex.value = Math.max(0, selectedIndex.value - 1);
  } else if (e.key === 'Enter' && !e.isComposing) {
    e.preventDefault();
    if (searchLoading.value) {
      pendingNewtabEnter = {
        query: query.value.trim(),
        metaOrCtrl: e.metaKey || e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
      };
      return;
    }
    executeNewtabEnter(e.metaKey || e.ctrlKey, e.altKey, e.shiftKey);
  }
}

function openDesktopRoute(route: 'open' | 'topsites' | 'settings' | 'pair-pending') {
  const url =
    route === 'settings'
      ? 'gogems://settings?tab=topsites'
      : route === 'topsites'
        ? 'gogems://topsites'
        : route === 'pair-pending'
          ? 'gogems://pair-pending'
          : 'gogems://open';
  window.location.href = url;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function onRuntimeMessage(msg: any) {
  if (msg?.type === 'newtab_state_updated' && msg.state) {
    state.value = msg.state;
    applyExtLanguage(msg.state.language);
    void probeOpenTopSites();
  }
}

async function syncWithBackground() {
  try {
    const res = await extApi.runtime.sendMessage({ type: 'newtab_get_state' });
    if (res) {
      state.value = res;
      applyExtLanguage(res.language);
      void probeOpenTopSites();
    }
  } catch {
    state.value.connectionState = 'disconnected';
  }
}

async function reconnectDesktop() {
  try {
    const res = await extApi.runtime.sendMessage({ type: 'newtab_reconnect' });
    if (res) {
      state.value = res;
      applyExtLanguage(res.language);
      void probeOpenTopSites();
    }
  } catch {
    state.value.connectionState = 'disconnected';
  }
}

function handleVisibilityOrFocus() {
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (state.value.connectionState === 'disconnected' || state.value.connectionState === 'rejected') {
    void reconnectDesktop();
  }
}

watch(currentLang, () => {
  if (typeof document !== 'undefined') {
    document.title = t('Gogems 新标签页');
  }
}, { immediate: true });

onMounted(() => {
  extApi.runtime.onMessage.addListener(onRuntimeMessage);
  window.addEventListener('focus', handleVisibilityOrFocus);
  document.addEventListener('visibilitychange', handleVisibilityOrFocus);
  void syncWithBackground();
});

onUnmounted(() => {
  extApi.runtime.onMessage.removeListener(onRuntimeMessage);
  window.removeEventListener('focus', handleVisibilityOrFocus);
  document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
});
</script>

<template>
  <div class="newtab-shell" @mousedown="handleShellMouseDown">
    <main class="center-col">
      <!-- 1. 顶部居中搜索框（P11：搜全部收藏，无匹配回退默认搜索引擎） -->
      <div ref="searchWrapRef" class="search-wrap">
        <div class="search-pill">
          <svg class="search-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="7.5" />
            <path d="M20 20l-3.6-3.6" stroke-linecap="round" />
          </svg>
          <input
            ref="searchInputRef"
            v-model="query"
            class="search-field"
            type="text"
            autocomplete="off"
            :placeholder="t('搜索全部收藏，或输入网址')"
            @compositionstart="isSearchComposing = true"
            @compositionend="onSearchCompositionEnd"
            @keydown="handleSearchKeydown"
          />
          <button
            v-if="isSearching"
            type="button"
            class="search-clear"
            :title="t('清空')"
            :aria-label="t('清空')"
            @click="query = ''; searchInputRef?.focus()"
          >
            ✕
          </button>
        </div>

        <div v-if="isSearching" class="dropdown">
          <div v-if="searchLoading && searchResults.length === 0" class="drop-note">{{ t('搜索中…') }}</div>
          <div v-else-if="!searchLoading && searchStatus === 'timeout'" class="drop-note">
            {{ t('搜索超时，请重试，或选择下方使用默认搜索引擎') }}
          </div>
          <div v-else-if="!searchLoading && !searchOnline" class="drop-note">
            {{ t('Gogems 桌面端未运行，按 ↩ 直接用浏览器默认搜索引擎搜索') }}
          </div>
          <div v-else-if="!searchLoading && searchResults.length === 0" class="drop-note">
            {{ tf('没有找到与「{0}」匹配的收藏', query) }}
          </div>

          <button
            v-for="(item, idx) in searchResults"
            :key="item.gid"
            type="button"
            class="drop-item"
            :class="{ active: idx === selectedIndex }"
            @mouseenter="selectedIndex = idx"
            @click="(e) => item.url && openTargetUrl(
              item.url,
              item.gid,
              e.altKey,
              (item.incognito_paused && !e.shiftKey)
                ? null
                : (e.metaKey || e.ctrlKey || (!(e.altKey && !e.shiftKey && item.effective_incognito) && Boolean(item.effective_incognito)))
                  ? (item.effective_endpoint_id ?? null)
                  : null,
              e.shiftKey,
              Boolean(item.effective_incognito),
              Boolean(item.incognito_paused),
              false
            )"
          >
            <span class="drop-icon">
              <img
                v-if="item.url && !item.effective_incognito && !item.incognito_paused && !brokenFavicons.has(item.url) && faviconFor(item.url)"
                :src="faviconFor(item.url)"
                alt=""
                @error="brokenFavicons.add(item.url)"
              />
              <span v-else class="mono">{{ monogramFor({ title: item.title, url: item.url || '' }) }}</span>
            </span>
            <span class="drop-title">{{ item.title }}</span>
            <span class="drop-path">{{ item.folder_path === '本浏览器收藏' ? t('本浏览器收藏') : (item.folder_path || item.domain) }}</span>
            <span v-if="item.effective_incognito" class="incog-pill">{{ t('无痕') }}</span>
            <span v-else-if="item.incognito_paused" class="incog-paused-pill">{{ t('无痕已暂停') }}</span>
            <span v-if="item.semantic_match" class="sem-pill">{{ t('语义') }}</span>
            <span v-if="!item.effective_incognito && openSearchGids.has(item.gid)" class="open-pill">
              <span class="open-dot"></span>{{ t('已打开') }}
            </span>
          </button>

          <button
            type="button"
            class="drop-item web-row"
            :class="{ active: selectedIndex === searchResults.length }"
            @mouseenter="selectedIndex = searchResults.length"
            @click="searchWithDefaultEngine(query)"
          >
            <svg class="web-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="11" cy="11" r="7.5" />
              <path d="M20 20l-3.6-3.6" stroke-linecap="round" />
            </svg>
            <span class="drop-title">
              {{ looksLikeDirectUrl(query) ? tf('前往 {0}', query.trim()) : tf('用浏览器默认搜索引擎搜索「{0}」', query.trim()) }}
            </span>
            <span class="enter-hint">↩</span>
          </button>
          <div v-if="searchResults.length" class="drop-kbd-hint">
            <template v-if="selectedSearchItem?.effective_incognito">
              <span>{{ t('↩ 无痕打开') }}</span>
              <span>{{ t('⌥↩ 普通窗口') }}</span>
              <span v-if="isOnline && selectedSearchItem?.effective_endpoint_id">{{ t('⌘↩ 默认浏览器') }}</span>
            </template>
            <template v-else>
              <span>{{ selectedSearchItem ? (openSearchGids.has(selectedSearchItem.gid) ? t('↩ 切换') : t('↩ 当前浏览器打开')) : t('↩ 网页搜索') }}</span>
              <template v-if="selectedSearchItem">
                <span>{{ t('⇧↩ 无痕') }}</span>
                <span>{{ t('⌥↩ 新开') }}</span>
                <span v-if="isOnline && selectedSearchItem.effective_endpoint_id">{{ t('⌘↩ 默认浏览器') }}</span>
              </template>
            </template>
          </div>
        </div>
      </div>

      <!-- 未配对时的非侵入轻量关联提示条（FR-02 v0.6.2） -->
      <div v-if="!state.paired && state.connectionState === 'pairing'" class="pair-banner">
        <span>{{ t('正在关联 Gogems 新标签页，请在 Gogems 中点击「允许」') }}</span>
        <button type="button" class="text-link" @click="openDesktopRoute('pair-pending')">{{ t('打开 Gogems') }}</button>
      </div>

      <!-- 2. 常用网站网格（8 / 16 / 24 个，首屏秒显缓存，绝不显示访问次数） -->
      <div
        v-if="visibleSites.length > 0"
        class="sites-grid"
      >
        <button
          v-for="site in visibleSites"
          :key="site.id"
          type="button"
          class="site-tile"
          :title="
            site.effective_incognito
              ? tf('{0}（{1} · 默认无痕打开，不计入热度）', site.title, shortDomain(site.url))
              : site.incognito_paused
                ? tf('{0}（{1} · 无痕规则已暂停，点击确认，⇧+点击本次无痕打开）', site.title, shortDomain(site.url))
                : openSiteIds.has(site.id)
                  ? tf('{0}（{1} · 已打开，点击切换，⌥+点击新开）', site.title, shortDomain(site.url))
                  : `${site.title} (${shortDomain(site.url)})`
          "
          @click="(e) => openTargetUrl(
            site.url,
            null,
            e.altKey,
            (site.incognito_paused && !e.shiftKey)
              ? null
              : (!(e.altKey && !e.shiftKey && site.effective_incognito) && Boolean(site.effective_incognito))
                ? (site.effective_endpoint_id ?? null)
                : null,
            e.shiftKey,
            Boolean(site.effective_incognito),
            Boolean(site.incognito_paused),
            false
          )"
        >
          <span
            class="tile-plate"
            :class="{ opened: !site.effective_incognito && openSiteIds.has(site.id), incognito: site.effective_incognito }"
          >
            <img
              v-if="!site.effective_incognito && !site.incognito_paused && !brokenFavicons.has(site.url) && faviconFor(site.url)"
              :src="faviconFor(site.url)"
              class="tile-fav"
              alt=""
              @error="brokenFavicons.add(site.url)"
            />
            <span v-else class="tile-mono">{{ monogramFor(site) }}</span>
            <span v-if="site.effective_incognito" class="tile-incog-badge" :title="t('默认无痕打开')">{{ t('无痕') }}</span>
            <span v-else-if="site.incognito_paused" class="tile-paused-dot" :title="t('无痕已暂停')"></span>
            <span v-else-if="openSiteIds.has(site.id)" class="tile-open-dot" :title="t('已打开')"></span>
            <span v-if="site.pinned" class="tile-pin" :title="t('已固定')">★</span>
          </span>
          <span class="tile-label">{{ site.title }}</span>
        </button>
      </div>

      <div v-else-if="cacheLoaded" class="empty-grid">
        <p>{{ t('还没有常用网站，可在 Gogems「常用网站」页固定你的常用入口。') }}</p>
        <button type="button" class="ghost-btn" @click="openDesktopRoute('topsites')">{{ t('在 Gogems 中添加') }}</button>
      </div>

      <!-- 3. 底部同步状态一行小字（FR-28） -->
      <div class="status-line">
        <template v-if="isOnline">
          <span class="status-dot online"></span>
          <span>{{ tf('这 {0} 个常用网站在你的各浏览器新标签页里保持一致', visibleSites.length) }}</span>
          <button type="button" class="text-link" @click="openDesktopRoute('topsites')">{{ t('编辑') }}</button>
        </template>
        <template v-else-if="isConnectingOrPairing">
          <span class="status-dot connecting"></span>
          <span>{{ t('正在连接 Gogems 桌面端…') }}</span>
        </template>
        <template v-else>
          <span class="status-dot offline"></span>
          <span>{{ t('Gogems 没有运行，列表可能不是最新的') }}</span>
          <button type="button" class="text-link" @click="reconnectDesktop">{{ t('重连') }}</button>
          <span class="status-sep">·</span>
          <button type="button" class="text-link" @click="openDesktopRoute('open')">{{ t('打开 Gogems') }}</button>
          <template v-if="canSelfUninstall">
            <span class="status-sep">·</span>
            <button type="button" class="text-link muted" @click="handleUninstallSelf">{{ t('移除此扩展') }}</button>
          </template>
        </template>
      </div>
    </main>

    <div v-if="toastMessage" class="newtab-toast" role="status">{{ toastMessage }}</div>

    <!-- 左下角轻水印 & 右下角设置齿轮（打开 Gogems 设置 › 常用网站，FR-22 / FR-28） -->
    <div class="corner-brand">{{ t('Gogems 新标签页') }}</div>
    <button
      type="button"
      class="corner-gear"
      :title="t('自定义新标签页（打开 Gogems 常用网站设置）')"
      :aria-label="t('自定义新标签页')"
      @click="openDesktopRoute('settings')"
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
        <circle cx="12" cy="12" r="3.2" />
        <path
          d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        />
      </svg>
    </button>
  </div>
</template>

<style scoped>
.newtab-shell {
  min-height: 100vh;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 10vh 32px 56px;
  box-sizing: border-box;
}
.center-col {
  width: 100%;
  max-width: 900px;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.search-wrap {
  width: min(600px, 100%);
  position: relative;
  z-index: 10;
}
.search-pill {
  height: 48px;
  border-radius: 24px;
  padding: 0 18px;
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--surface);
  box-shadow: var(--shadow-search);
}
.search-ico {
  width: 17px;
  height: 17px;
  color: var(--text-3);
  flex: none;
}
.search-field {
  flex: 1;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--text);
  font-size: 15px;
}
.search-field::placeholder {
  color: var(--text-3);
}
.search-clear {
  border: none;
  background: var(--fill);
  color: var(--text-3);
  width: 22px;
  height: 22px;
  border-radius: 50%;
  font-size: 11px;
  display: grid;
  place-items: center;
  cursor: pointer;
  flex: none;
}
.search-clear:hover {
  color: var(--text);
}
.dropdown {
  position: absolute;
  left: 0;
  right: 0;
  top: 56px;
  border-radius: 16px;
  padding: 6px;
  background: var(--surface);
  box-shadow: var(--shadow-pop);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.drop-note {
  padding: 8px 12px 6px;
  font-size: 12px;
  color: var(--text-2);
}
.drop-item {
  width: 100%;
  height: 38px;
  padding: 0 10px;
  border: none;
  border-radius: 10px;
  background: transparent;
  color: var(--text);
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  text-align: left;
  font-size: 13px;
}
.drop-item.active,
.drop-item:hover {
  background: var(--accent);
  color: #ffffff;
}
.drop-icon {
  width: 18px;
  height: 18px;
  border-radius: 4px;
  overflow: hidden;
  display: grid;
  place-items: center;
  flex: none;
  background: var(--fill);
}
.drop-icon img {
  width: 16px;
  height: 16px;
  object-fit: contain;
}
.mono {
  font-size: 10.5px;
  font-weight: 600;
}
.drop-title {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.drop-path {
  max-width: 170px;
  font-size: 11.5px;
  opacity: 0.65;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sem-pill {
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 6px;
  background: rgba(88, 86, 214, 0.14);
  color: var(--accent);
}
.drop-item.active .sem-pill {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}
.open-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10.5px;
  padding: 1px 7px;
  border-radius: 99px;
  background: rgba(52, 199, 89, 0.16);
  color: #248a3d;
}
.incog-pill {
  font-size: 10.5px;
  padding: 1px 7px;
  border-radius: 99px;
  background: rgba(124, 58, 237, 0.15);
  color: #6d28d9;
  font-weight: 500;
}
.incog-paused-pill {
  font-size: 10.5px;
  padding: 1px 7px;
  border-radius: 99px;
  background: rgba(142, 142, 147, 0.18);
  color: #6e6e73;
}
.drop-item.active .incog-pill,
.drop-item.active .incog-paused-pill {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}
.open-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--green);
}
.drop-item.active .open-pill {
  background: rgba(255, 255, 255, 0.22);
  color: #ffffff;
}
.drop-item.active .open-dot {
  background: #ffffff;
}
.web-ico {
  width: 15px;
  height: 15px;
  margin-left: 2px;
  opacity: 0.75;
  flex: none;
}
.enter-hint {
  font-size: 11.5px;
  opacity: 0.7;
}
.pair-banner {
  margin-top: 16px;
  padding: 8px 14px;
  border-radius: 10px;
  background: rgba(88, 86, 214, 0.11);
  font-size: 12.5px;
  display: flex;
  align-items: center;
  gap: 10px;
}
.sites-grid {
  margin-top: 44px;
  display: grid;
  grid-template-columns: repeat(auto-fit, 104px);
  width: 100%;
  max-width: 874px;
  justify-content: center;
  gap: 24px 6px;
  justify-items: center;
}
.site-tile {
  width: 96px;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 4px;
  border-radius: 14px;
  transition: transform 0.16s ease;
}
.site-tile:hover {
  transform: translateY(-2px);
}
.tile-plate {
  position: relative;
  width: 64px;
  height: 64px;
  border-radius: 16px;
  background: var(--plate);
  box-shadow: 0 0 0 0.5px var(--border), 0 4px 12px rgba(0, 0, 0, 0.06);
  display: grid;
  place-items: center;
  transition: box-shadow 0.16s ease, transform 0.16s ease;
}
.site-tile:hover .tile-plate {
  box-shadow: 0 0 0 1px rgba(88, 86, 214, 0.35), 0 8px 18px rgba(0, 0, 0, 0.1);
}
.tile-plate.opened {
  box-shadow: 0 0 0 1.2px rgba(52, 199, 89, 0.55), 0 4px 12px rgba(0, 0, 0, 0.06);
}
.tile-plate.incognito {
  box-shadow: 0 0 0 1.2px rgba(124, 58, 237, 0.45), 0 4px 12px rgba(124, 58, 237, 0.08);
}
.tile-incog-badge {
  position: absolute;
  bottom: -6px;
  left: 50%;
  transform: translateX(-50%);
  padding: 1px 6px;
  border-radius: 99px;
  font-size: 9px;
  font-weight: 600;
  background: #6d28d9;
  color: #ffffff;
  white-space: nowrap;
  border: 1.5px solid var(--bg);
}
.tile-paused-dot {
  position: absolute;
  top: 6px;
  left: 6px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #8e8e93;
}
.newtab-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  padding: 9px 16px;
  border-radius: 10px;
  background: rgba(28, 28, 30, 0.92);
  color: #ffffff;
  font-size: 12.5px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.22);
  z-index: 40;
}
.tile-fav {
  width: 30px;
  height: 30px;
  border-radius: 7px;
  object-fit: contain;
}
.tile-mono {
  font-size: 22px;
  font-weight: 700;
  color: var(--accent);
}
.tile-open-dot {
  position: absolute;
  top: 6px;
  left: 6px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--green);
}
.tile-pin {
  position: absolute;
  top: -5px;
  right: -5px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--accent);
  color: #ffffff;
  font-size: 9px;
  display: grid;
  place-items: center;
  border: 2px solid var(--bg);
}
.tile-label {
  width: 100%;
  font-size: 12px;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text);
}
.empty-grid {
  margin-top: 52px;
  text-align: center;
  color: var(--text-2);
  font-size: 13px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.ghost-btn {
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  border-radius: 8px;
  padding: 6px 14px;
  font-size: 12.5px;
  cursor: pointer;
}
.status-line {
  margin-top: 40px;
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  color: var(--text-2);
}
.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
}
.status-dot.online {
  background: var(--green);
}
.status-dot.connecting {
  background: var(--accent);
}
.status-dot.offline {
  background: #ff9500;
}
.text-link {
  border: none;
  background: none;
  color: var(--accent);
  font-size: 12px;
  cursor: pointer;
  padding: 0 2px;
}
.text-link:hover {
  text-decoration: underline;
}
.text-link.muted {
  color: var(--text-3);
}
.text-link.muted:hover {
  color: var(--text-2);
}
.status-sep {
  color: var(--text-3);
  user-select: none;
}
.corner-brand {
  position: fixed;
  left: 18px;
  bottom: 16px;
  font-size: 11.5px;
  color: var(--text-3);
}
.corner-gear {
  position: fixed;
  right: 16px;
  bottom: 14px;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--text-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}
.corner-gear:hover {
  background: var(--fill);
  color: var(--text);
}
.corner-gear svg {
  width: 17px;
  height: 17px;
}
.drop-kbd-hint {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 7px 14px;
  border-top: 1px solid var(--border);
  font-size: 11px;
  color: var(--text-3);
}
@media (prefers-color-scheme: dark) {
  .open-pill {
    background: rgba(48, 209, 88, 0.2);
    color: #30d158;
  }
  .incog-pill {
    background: rgba(124, 58, 237, 0.28);
    color: #c4b5fd;
  }
  .incog-paused-pill {
    background: rgba(142, 142, 147, 0.26);
    color: #aeaeb2;
  }
  .sem-pill {
    background: rgba(139, 137, 255, 0.22);
    color: #a5a3ff;
  }
  .text-link {
    color: #8b89ff;
  }
}
</style>
