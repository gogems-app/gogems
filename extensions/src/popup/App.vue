<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import type {
  BookmarkPrefsResponse,
  BookmarkSyncItem,
  CachedTopSite,
  ExtensionUiState,
  FolderSuggestionItem,
  PopupSearchItem,
  WireBrowserOption,
} from '../shared/protocol';
import {
  canUninstallSelf,
  extApi,
  formatBrowserDisplayName,
  resolveRoots,
  uninstallSelfExtension,
} from '../shared/adapter';
import { applyExtLanguage, currentLang, t, tf } from '../shared/i18n';
import { classifyMatchMode } from '../shared/tabMatch';
import FolderTreePicker, { type FolderTreeNode } from './FolderTreePicker.vue';
import chromeIcon from '../assets/browsers/chrome.png';
import edgeIcon from '../assets/browsers/edge.png';
import firefoxIcon from '../assets/browsers/firefox.png';
import safariIcon from '../assets/browsers/safari.png';
import doubaoIcon from '../assets/browsers/doubao.png';

const isGrantTabsMode =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('grant') === 'tabs';
const isWelcomeMode =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('welcome') === '1';

const state = ref<ExtensionUiState>({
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
  browserKind: '',
  browserName: '浏览器',
  target: 'chrome',
  topSites: [],
  topSitesAutoRecommend: true,
  hasTopSitesPermission: false,
  hasTabsPermission: false,
  reuseOpenTab: true,
  isProUnlocked: false,
  browsers: [],
});

const displayBrowserName = computed(() =>
  formatBrowserDisplayName(state.value.browserKind, state.value.browserName, currentLang.value)
);

const query = ref('');
const searchResults = ref<PopupSearchItem[]>([]);
const searchLoading = ref(false);
const webSearchPending = ref(false);
const searchError = ref<string | null>(null);
const offlineSearchFallback = ref(false);
const selectedIndex = ref(0);
const choosingBrowserIndex = ref<number | null>(null);
const chooserIncognito = ref(false);
const searchInputRef = ref<HTMLInputElement | null>(null);
const resultListRef = ref<HTMLDivElement | null>(null);
const openTopSiteIds = ref<Set<string>>(new Set());
const openSearchGids = ref<Set<string>>(new Set());
const grantResultMessage = ref<string | null>(null);
const grantErrorMessage = ref<string | null>(null);
const showTabsExplainCard = ref(false);
const tabsPromptDismissed = ref(false);

const browserTabsPromptHint = computed(() =>
  state.value.target === 'firefox'
    ? t('浏览器接下来会提示「访问浏览器标签页」。Gogems 仅在本地内存中比对已打开的网址，不读取浏览历史、不访问隐私窗口，其他网址绝不离开浏览器、不写库、不记日志。')
    : t('浏览器接下来会提示「读取您的浏览记录」（Chromium 对标签页网址权限的统一说明）。Gogems 仅在本地内存中比对当前打开的网址，不读取完整浏览记录、不访问无痕窗口，其他网址绝不离开浏览器、不写库、不记日志。')
);

// FR-23 收藏当前页状态
const stateLoaded = ref(false);
const activeTabTitle = ref('');
const activeTabUrl = ref('');
const activeTabIsIncognito = ref(false);
const existingBookmarkId = ref<string | null>(null);
const selectedFolderId = ref<string>('');
const folderNodes = ref<FolderTreeNode[]>([]);
const folderPickerOpen = ref(false);
const suggestedFolders = ref<FolderSuggestionItem[]>([]);
const saveBanner = ref<string | null>(null);
const saveFailed = ref(false);
const newlySavedId = ref<string | null>(null);
const loadingPage = ref(true);
const selectedSuggestionGid = ref<string | null>(null);
const userManuallyPickedFolder = ref(false);
const prefsExpanded = ref(false);
const bookmarkPrefs = ref<BookmarkPrefsResponse | null>(null);
const selectedOpenerId = ref<string>('');
const userEditedOpener = ref(false);
const incognitoChoice = ref<'inherit' | 'always' | 'normal'>('inherit');
const userEditedIncognito = ref(false);
const bookmarkSyncItems = ref<BookmarkSyncItem[]>([]);
const isSaving = ref(false);
let searchGeneration = 0;
let probeGeneration = 0;
let bookmarkStatusGeneration = 0;
let bookmarkPrefsGeneration = 0;
let bookmarkStatusTimer: ReturnType<typeof setTimeout> | null = null;

const isPro = computed(() => Boolean(state.value.isProUnlocked));
const availableBrowsers = computed<WireBrowserOption[]>(() => state.value.browsers ?? []);
const connectedBrowserCount = computed(() => {
  if (availableBrowsers.value.length > 0) return availableBrowsers.value.length;
  if (bookmarkSyncItems.value.length > 0) return bookmarkSyncItems.value.length;
  return state.value.connectionState === 'online' ? 1 : 0;
});
const activeTabHost = computed(() => {
  try {
    return new URL(activeTabUrl.value).hostname.replace(/^www\./i, '');
  } catch {
    return activeTabUrl.value;
  }
});
const topEight = computed<CachedTopSite[]>(() => state.value.topSites.slice(0, 8));
const isSearching = computed(() => query.value.trim().length > 0);
const webSearchSelected = computed(() => selectedIndex.value === searchResults.value.length);
const canSaveCurrentPage = computed(
  () => activeTabUrl.value.startsWith('http://') || activeTabUrl.value.startsWith('https://')
);
const selectedSearchItemIsOpen = computed(() => {
  if (!isSearching.value) return false;
  const hit = searchResults.value[selectedIndex.value];
  return Boolean(hit && openSearchGids.value.has(hit.gid));
});
const selectedSuggestion = computed(() => suggestedFolders.value.find((item) => item.gid === selectedSuggestionGid.value));
const browserIcons: Record<string, string> = { chrome: chromeIcon, edge: edgeIcon, firefox: firefoxIcon, safari: safariIcon, doubao: doubaoIcon };

const folderOpenerLabel = computed(() => {
  const name = bookmarkPrefs.value?.folder_opener_name;
  return name ? tf('跟随文件夹（{0}）', name) : t('跟随文件夹');
});

const effectiveOpenerBrowser = computed<WireBrowserOption | null>(() => {
  if (isPro.value && selectedOpenerId.value) {
    return availableBrowsers.value.find((b) => b.id === selectedOpenerId.value) ?? null;
  }
  return null;
});

const effectiveTargetSupportsIncognito = computed(() => {
  if (effectiveOpenerBrowser.value) {
    return effectiveOpenerBrowser.value.supports_incognito;
  }
  const kind = (bookmarkPrefs.value?.folder_opener_kind || state.value.browserKind || '').toLowerCase();
  return kind !== 'safari' && kind !== 'doubao';
});

const parentFolderEffectiveIncognito = computed(() => {
  if (typeof bookmarkPrefs.value?.folder_effective_incognito === 'boolean') {
    return bookmarkPrefs.value.folder_effective_incognito;
  }
  if (existingBookmarkId.value) {
    return Boolean(bookmarkPrefs.value?.inherited_incognito);
  }
  return Boolean(bookmarkPrefs.value?.effective_incognito);
});

const effectiveIncognitoOn = computed(() => {
  if (!isPro.value) return false;
  if (incognitoChoice.value === 'always') return true;
  if (incognitoChoice.value === 'normal') return false;
  return parentFolderEffectiveIncognito.value;
});

const incognitoIsInherited = computed(
  () => isPro.value && incognitoChoice.value === 'inherit' && parentFolderEffectiveIncognito.value
);

const prefsSummaryOpener = computed(() => {
  if (isPro.value && selectedOpenerId.value) {
    const b = availableBrowsers.value.find((x) => x.id === selectedOpenerId.value);
    if (b) {
      return b.id === state.value.endpointId ? tf('{0}（当前）', b.display_name) : b.display_name;
    }
  }
  if (!existingBookmarkId.value && !isPro.value) {
    return bookmarkPrefs.value?.folder_opener_name
      ? tf('跟随文件夹（{0}）', bookmarkPrefs.value.folder_opener_name)
      : tf('{0}（当前）', displayBrowserName.value);
  }
  return folderOpenerLabel.value;
});

function isSuggestionSelected(sug: FolderSuggestionItem): boolean {
  if (selectedSuggestionGid.value && selectedSuggestionGid.value === sug.gid) return true;
  if (sug.native_id && selectedFolderId.value === sug.native_id) return true;
  const normSugPath = sug.path.replace(/\s*\/\s*/g, ' › ');
  const cur = folderNodes.value.find((f) => f.id === selectedFolderId.value);
  return Boolean(cur && cur.compactPath === normSugPath);
}

async function refreshBookmarkPrefs() {
  const gen = ++bookmarkPrefsGeneration;
  if (state.value.connectionState !== 'online' || !canSaveCurrentPage.value) {
    bookmarkPrefs.value = null;
    if (!existingBookmarkId.value && !userEditedOpener.value) {
      selectedOpenerId.value = isPro.value && state.value.endpointId ? state.value.endpointId : '';
    }
    return;
  }
  try {
    const res = await extApi.runtime.sendMessage({
      type: 'popup_get_bookmark_prefs',
      native_id: existingBookmarkId.value,
      folder_native_id: selectedFolderId.value || null,
      url: activeTabUrl.value || null,
    });
    if (gen !== bookmarkPrefsGeneration) return;
    bookmarkPrefs.value = (res ?? null) as BookmarkPrefsResponse | null;
    if (!userEditedOpener.value) {
      if (existingBookmarkId.value) {
        selectedOpenerId.value = bookmarkPrefs.value?.default_endpoint_id ?? '';
      } else {
        // 新增收藏时默认当前浏览器（Pro），免费版遵循文件夹分流不写单条覆盖
        selectedOpenerId.value = isPro.value && state.value.endpointId ? state.value.endpointId : '';
      }
    }
    if (!userEditedIncognito.value) {
      if (existingBookmarkId.value && bookmarkPrefs.value?.incognito_mode === 'always') {
        incognitoChoice.value = 'always';
      } else if (existingBookmarkId.value && bookmarkPrefs.value?.incognito_mode === 'normal') {
        incognitoChoice.value = 'normal';
      } else {
        incognitoChoice.value = 'inherit';
      }
    }
  } catch {
    if (gen === bookmarkPrefsGeneration) bookmarkPrefs.value = null;
  }
}

watch(
  [existingBookmarkId, selectedFolderId, activeTabUrl, () => state.value.connectionState, () => state.value.isProUnlocked, () => state.value.endpointId],
  () => {
    void refreshBookmarkPrefs();
  }
);

function toggleBookmarkIncognito() {
  if (!isPro.value) {
    openUpgrade('incognito');
    return;
  }
  userEditedIncognito.value = true;
  const parentWouldBeIncog = parentFolderEffectiveIncognito.value;
  if (effectiveIncognitoOn.value) {
    incognitoChoice.value = parentWouldBeIncog ? 'normal' : 'inherit';
  } else {
    incognitoChoice.value = parentWouldBeIncog ? 'inherit' : 'always';
  }
}

function isSafeWebUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function openUpgrade(reason: 'incognito' | 'opener' | 'general' = 'general') {
  window.open(`gogems://upgrade?reason=${encodeURIComponent(reason)}`, '_blank');
}

function faviconUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return ['http:', 'https:'].includes(parsed.protocol) ? `${parsed.origin}/favicon.ico` : '';
  } catch {
    return '';
  }
}

function hideMissingFavicon(event: Event) {
  (event.target as HTMLImageElement).style.display = 'none';
}

async function refreshBookmarkSyncStatus() {
  const generation = ++bookmarkStatusGeneration;
  const id = existingBookmarkId.value;
  if (state.value.connectionState !== 'online' || isSaving.value) {
    bookmarkSyncItems.value = [];
    return;
  }
  try {
    const items = await extApi.runtime.sendMessage({ type: 'popup_bookmark_sync_status', native_id: id ?? '' });
    if (generation === bookmarkStatusGeneration && id === existingBookmarkId.value) {
      bookmarkSyncItems.value = Array.isArray(items) ? items : [];
    }
  } catch {
    if (generation === bookmarkStatusGeneration) bookmarkSyncItems.value = [];
  }
  if (generation === bookmarkStatusGeneration) {
    bookmarkStatusTimer = setTimeout(() => void refreshBookmarkSyncStatus(), 3000);
  }
}

watch([existingBookmarkId, () => state.value.connectionState, isSaving], () => {
  if (bookmarkStatusTimer) clearTimeout(bookmarkStatusTimer);
  void refreshBookmarkSyncStatus();
});

function bookmarkSyncLabel(phase: BookmarkSyncItem['phase']): string {
  switch (phase) {
    case 'synced': return t('已同步');
    case 'failed': return t('同步失败');
    case 'offline': return t('离线');
    case 'paused': return t('已暂停');
    default: return t('等待同步');
  }
}

async function probeOpenTopSites() {
  if (!state.value.reuseOpenTab || !state.value.hasTabsPermission || topEight.value.length === 0) {
    openTopSiteIds.value = new Set();
    return;
  }
  try {
    const candidates = topEight.value
      .filter((s) => !s.effective_incognito)
      .map((s) => ({
        id: s.id,
        url: s.url,
        match_mode: classifyMatchMode(s.url),
      }));
    if (candidates.length === 0) {
      openTopSiteIds.value = new Set();
      return;
    }
    const res = await extApi.runtime.sendMessage({
      type: 'popup_check_open_urls',
      candidates,
    });
    openTopSiteIds.value = new Set(Array.isArray(res?.matchedIds) ? res.matchedIds : []);
  } catch {
    openTopSiteIds.value = new Set();
  }
}

async function probeOpenSearchResults() {
  const generation = ++probeGeneration;
  if (
    !state.value.reuseOpenTab ||
    !state.value.hasTabsPermission ||
    searchResults.value.length === 0
  ) {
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
      if (generation === probeGeneration) openSearchGids.value = new Set();
      return;
    }
    const res = await extApi.runtime.sendMessage({
      type: 'popup_check_open_urls',
      candidates,
    });
    if (generation === probeGeneration) {
      openSearchGids.value = new Set(Array.isArray(res?.matchedIds) ? res.matchedIds : []);
    }
  } catch {
    if (generation === probeGeneration) openSearchGids.value = new Set();
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function onRuntimeMessage(msg: any) {
  if (msg?.type === 'ui_state_updated' && msg.state) {
    state.value = msg.state;
    applyExtLanguage(msg.state.language);
    void probeOpenTopSites();
  }
}

async function refresh() {
  try {
    const res = await extApi.runtime.sendMessage({ type: 'get_ui_state' });
    if (res) {
      state.value = res;
      applyExtLanguage(res.language);
      void probeOpenTopSites();
    }
  } finally {
    stateLoaded.value = true;
  }
}

async function loadFoldersTree(): Promise<string> {
  const roots = await resolveRoots();
  const tree = await extApi.bookmarks.getTree();
  const nodesOut: FolderTreeNode[] = [];

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function countBookmarksRecursive(node: any): number {
    if (!node) return 0;
    if (node.url) return 1;
    let sum = 0;
    for (const c of node.children ?? []) {
      sum += countBookmarksRecursive(c);
    }
    return sum;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  function collectFolders(nodes: any[], depth: number, parentId: string | null, parentPath: string, ancestors: string[]) {
    for (const n of nodes ?? []) {
      if (n.type === 'separator' || n.unmodifiable === 'managed' || n.folderType === 'managed') continue;
      if (roots.ignoredRootIds.has(n.id)) continue;
      if (!n.url && n.type !== 'bookmark') {
        const id = String(n.id);
        let rootKind: 'bar' | 'other' | 'menu' | null = null;
        if (depth === 0) {
          if (roots.barIds.includes(id)) rootKind = 'bar';
          else if (roots.menuIds.includes(id)) rootKind = 'menu';
          else rootKind = 'other';
        }
        const defaultRootTitle =
          rootKind === 'bar'
            ? t('书签栏')
            : rootKind === 'menu'
              ? t('书签菜单')
              : t('其他书签');
        const title = rootKind !== null ? defaultRootTitle : String(n.title || defaultRootTitle);
        const compactPath = parentPath ? `${parentPath} › ${title}` : title;
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const childFolders = (n.children ?? []).filter(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (c: any) => !c.url && c.type !== 'bookmark' && c.type !== 'separator' && c.unmodifiable !== 'managed' && c.folderType !== 'managed' && !roots.ignoredRootIds.has(c.id)
        );
        const bookmarkCount = countBookmarksRecursive(n);

        // 书签菜单为空且非当前选中时按需隐藏（与桌面端一致）
        if (rootKind === 'menu' && bookmarkCount === 0 && childFolders.length === 0 && selectedFolderId.value !== id) {
          continue;
        }

        nodesOut.push({
          id,
          parentId,
          title,
          compactPath,
          parentPath,
          depth,
          rootKind,
          hasChildren: childFolders.length > 0,
          bookmarkCount,
          ancestorIds: ancestors,
        });

        if (childFolders.length > 0) {
          collectFolders(childFolders, depth + 1, id, compactPath, [...ancestors, id]);
        }
      }
    }
  }

  collectFolders(tree?.[0]?.children ?? [], 0, null, '', []);
  folderNodes.value = nodesOut;
  return roots.preferredBarId;
}

let pageGeneration = 0;
async function loadCurrentTabAndFolders() {
  const generation = ++pageGeneration;
  suggestedFolders.value = [];
  try {
    const preferredBarId = await loadFoldersTree();
    if (!selectedFolderId.value) {
      selectedFolderId.value = preferredBarId;
    }

    const tabs = await extApi.tabs.query({ active: true, currentWindow: true });
    const tab = tabs?.[0];
    activeTabIsIncognito.value = Boolean(tab?.incognito);
    if (tab?.url) {
      activeTabUrl.value = String(tab.url);
      activeTabTitle.value = String(tab.title || tab.url);

      // 检查当前页是否已收藏（FR-23），排除托管目录及 Opera 回收站等非同步根目录
      const validFolderIds = new Set(folderNodes.value.map((f) => f.id));
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rawFound: any[] = await extApi.bookmarks.search({ url: activeTabUrl.value });
      const found = (rawFound ?? []).filter(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (n: any) => n.unmodifiable !== 'managed' && n.parentId && validFolderIds.has(String(n.parentId))
      );
      if (found.length > 0) {
        existingBookmarkId.value = String(found[0].id);
        activeTabTitle.value = String(found[0].title || activeTabTitle.value);
        if (found[0].parentId) selectedFolderId.value = String(found[0].parentId);
      } else {
        existingBookmarkId.value = null;
      }

      // P0-03：隐私/无痕窗口不自动将未收藏页面发往桌面端做文件夹推荐
      if (canSaveCurrentPage.value && !existingBookmarkId.value && !activeTabIsIncognito.value) {
        // Saving is independent of the optional desktop response.
        const url = activeTabUrl.value;
        void Promise.resolve(extApi.runtime.sendMessage({
          type: 'popup_suggest_folders', url, title: activeTabTitle.value,
        })).then(sug => {
          if (generation === pageGeneration && url === activeTabUrl.value &&
              !existingBookmarkId.value && Array.isArray(sug)) {
            suggestedFolders.value = sug;
            // 默认自动选中第一个推荐路径（仅在用户尚未手动调整文件夹时）
            if (sug.length > 0 && !userManuallyPickedFolder.value) {
              acceptSuggestedFolder(sug[0], true);
            }
          }
        }).catch(() => {});
      }
      void refreshBookmarkPrefs();
    }
  } catch {
    saveFailed.value = true;
    saveBanner.value = t('无法读取当前页面或收藏夹');
  } finally {
    loadingPage.value = false;
  }
}

async function handleCreateFolder(payload: {
  parentId: string;
  title: string;
  done: (createdId: string | null) => void;
}) {
  try {
    const created = await extApi.bookmarks.create({
      parentId: payload.parentId,
      title: payload.title,
    });
    const newId = created?.id ? String(created.id) : null;
    await loadFoldersTree();
    payload.done(newId);
  } catch (e) {
    saveBanner.value = tf('保存失败：{0}', String(e));
    payload.done(null);
  }
}

let isSearchComposing = ref(false);
let pendingPopupEnter: { query: string; metaOrCtrl: boolean; alt: boolean; shift: boolean } | null = null;

async function runPopupSearch(val: string) {
  const generation = ++searchGeneration;
  ++probeGeneration;
  searchError.value = null;
  const q = val.trim();
  if (!q) {
    selectedIndex.value = 0;
    searchResults.value = [];
    openSearchGids.value = new Set();
    searchLoading.value = false;
    offlineSearchFallback.value = false;
    pendingPopupEnter = null;
    return;
  }
  searchLoading.value = true;
  try {
    const res = await extApi.runtime.sendMessage({ type: 'popup_search', query: q, req_id: `popup-${generation}` });
    if (generation !== searchGeneration) return;
    selectedIndex.value = 0;
    openSearchGids.value = new Set();
    searchResults.value = res?.items ?? [];
    offlineSearchFallback.value = Boolean(res?.offlineFallback);
    void probeOpenSearchResults();
    if (pendingPopupEnter && pendingPopupEnter.query === q) {
      const pending = pendingPopupEnter;
      pendingPopupEnter = null;
      executePopupEnter(pending.metaOrCtrl, pending.alt, pending.shift);
    }
  } catch {
    if (generation === searchGeneration) {
      pendingPopupEnter = null;
      searchError.value = t('搜索失败，请重试');
    }
  } finally {
    if (generation === searchGeneration) searchLoading.value = false;
  }
}

function onSearchCompositionEnd() {
  isSearchComposing.value = false;
  void runPopupSearch(query.value);
}

watch(query, (val) => {
  if (isSearchComposing.value) return;
  pendingPopupEnter = null;
  choosingBrowserIndex.value = null;
  chooserIncognito.value = false;
  void runPopupSearch(val);
}, { flush: 'sync' });

function executePopupEnter(metaOrCtrl: boolean, alt: boolean, shift = false) {
  if (webSearchSelected.value || searchResults.value.length === 0) {
    void searchWithDefaultEngine();
    return;
  }
  const hit = searchResults.value[selectedIndex.value];
  if (hit?.url) {
    const chooserOpen = choosingBrowserIndex.value === selectedIndex.value;
    const incogOverride: boolean | null = shift
      ? true
      : chooserOpen
        ? chooserIncognito.value
        : (alt ? false : null);
    void openSearchItem(hit, { metaOrCtrl, alt, shift, incognitoOverride: incogOverride });
  }
}

function toggleSearchBrowserChooser(idx: number) {
  const hit = searchResults.value[idx];
  if (!hit?.url) return;
  selectedIndex.value = idx;
  if (choosingBrowserIndex.value === idx) {
    choosingBrowserIndex.value = null;
    chooserIncognito.value = false;
  } else {
    choosingBrowserIndex.value = idx;
    chooserIncognito.value = Boolean(hit.effective_incognito);
    void nextTick(() => {
      const groupEl = resultListRef.value?.children[idx] as HTMLElement | undefined;
      groupEl?.scrollIntoView({ block: 'nearest' });
    });
  }
}

async function openSearchItemInBrowser(
  item: PopupSearchItem,
  browser: WireBrowserOption,
  opts: { alt?: boolean; shift?: boolean } = {}
) {
  if (!item.url) return;
  if (!isSafeWebUrl(item.url)) {
    searchError.value = t('不支持打开此链接协议');
    return;
  }
  const wantIncog = chooserIncognito.value || Boolean(opts.shift);
  if (!isPro.value && browser.paused_by_plan) {
    openUpgrade('opener');
    return;
  }
  if (wantIncog && !browser.supports_incognito) {
    searchError.value = tf('{0} 不支持由外部启动无痕窗口', browser.display_name);
    return;
  }
  const incogOverride: boolean | null = wantIncog ? true : (item.incognito_paused ? null : false);
  await openInTargetBrowser(item, Boolean(opts.alt), wantIncog, browser.id, incogOverride, true);
}

async function openUrlInCurrentBrowser(url: string, forceNewTab = false, incognito = false) {
  if (!isSafeWebUrl(url)) {
    searchError.value = t('不支持打开此链接协议');
    saveFailed.value = true;
    saveBanner.value = t('不支持打开此链接协议');
    return;
  }
  const res = await extApi.runtime.sendMessage({
    type: 'popup_open_local',
    url,
    force_new_tab: forceNewTab,
    incognito,
    via: 'popup',
  });
  if (!res?.ok) {
    const errText = incognito
      ? t('离线状态下无法在当前浏览器直接打开无痕窗口，请启动 Gogems 桌面端后重试')
      : t('无法在目标浏览器打开，请重试');
    searchError.value = errText;
    saveFailed.value = true;
    saveBanner.value = errText;
    return;
  }
  window.close();
}

async function openSearchItem(
  item: PopupSearchItem,
  opts: { metaOrCtrl?: boolean; alt?: boolean; shift?: boolean; incognitoOverride?: boolean | null } = {}
) {
  if (!item.url) return;
  if (!isSafeWebUrl(item.url)) {
    searchError.value = t('不支持打开此链接协议');
    return;
  }
  const metaOrCtrl = Boolean(opts.metaOrCtrl);
  const alt = Boolean(opts.alt);
  const shift = Boolean(opts.shift);
  const incogOverride = opts.incognitoOverride !== undefined ? opts.incognitoOverride : (shift ? true : (alt ? false : null));
  const wantsRuleFlow = Boolean(item.effective_incognito || item.incognito_paused);

  if (state.value.connectionState === 'online') {
    if (incogOverride === true || wantsRuleFlow || (metaOrCtrl && hasCrossBrowserTarget(item))) {
      // P0-01：非用户显式选端时绝不伪造 bypass_paused_guard；处于 incognito_paused 且未按无痕时传 null 让桌面端弹出隐私安全确认
      const currentEndpointAllowed = !state.value.pausedByPlan ? (state.value.endpointId ?? null) : null;
      const targetEndpointId =
        item.incognito_paused && incogOverride !== true
          ? null
          : metaOrCtrl || (wantsRuleFlow && incogOverride !== false)
            ? (item.effective_endpoint_id ?? null)
            : currentEndpointAllowed;
      await openInTargetBrowser(item, alt, incogOverride === true, targetEndpointId, incogOverride, false);
      return;
    }
    await openUrlInCurrentBrowser(item.url, alt, false);
    return;
  }

  // 离线兜底：免费版已暂停无痕规则绝不静默以普通窗口打开
  if (item.incognito_paused && incogOverride !== true) {
    searchError.value = t('此收藏已暂停默认无痕规则，请启动 Gogems 确认或按住 ⇧ 点击本次无痕打开');
    return;
  }
  await openUrlInCurrentBrowser(
    item.url,
    alt,
    incogOverride === true || (incogOverride !== false && Boolean(item.effective_incognito))
  );
}

async function openTopSiteItem(site: CachedTopSite, opts: { alt?: boolean; shift?: boolean } = {}) {
  if (!isSafeWebUrl(site.url)) {
    saveFailed.value = true;
    saveBanner.value = t('不支持打开此链接协议');
    return;
  }
  const alt = Boolean(opts.alt);
  const shift = Boolean(opts.shift);
  const wantsRuleFlow = Boolean(site.effective_incognito || site.incognito_paused);
  const incogOverride: boolean | null = shift ? true : (alt ? false : null);

  if (state.value.connectionState === 'online' && (wantsRuleFlow || shift)) {
    try {
      const currentEndpointAllowed = !state.value.pausedByPlan ? (state.value.endpointId ?? null) : null;
      const targetEndpointId =
        site.incognito_paused && !shift
          ? null
          : wantsRuleFlow && incogOverride !== false
            ? (site.effective_endpoint_id ?? null)
            : currentEndpointAllowed;
      const res = await extApi.runtime.sendMessage({
        type: 'popup_open_in_target',
        url: site.url,
        target_endpoint_id: targetEndpointId,
        user_explicit_target: false,
        force_new_tab: alt,
        incognito: shift,
        incognito_override: incogOverride,
        bypass_paused_guard: shift,
        via: 'popup',
      });
      if (res?.ok || res?.incognito_guard) {
        window.close();
        return;
      }
      saveFailed.value = true;
      saveBanner.value = t('无法在目标浏览器无痕打开，请重试');
      return;
    } catch {
      saveFailed.value = true;
      saveBanner.value = t('无法在目标浏览器无痕打开，请重试');
      return;
    }
  }

  if (site.incognito_paused && !shift) {
    saveFailed.value = true;
    saveBanner.value = t('此网站已暂停默认无痕规则，请启动 Gogems 确认或按住 ⇧ 点击本次无痕打开');
    return;
  }
  await openUrlInCurrentBrowser(
    site.url,
    alt,
    incogOverride === true || (incogOverride !== false && Boolean(site.effective_incognito))
  );
}

function hasCrossBrowserTarget(item: PopupSearchItem): boolean {
  return (
    state.value.connectionState === 'online' &&
    ((Boolean(item.effective_endpoint_id) && item.effective_endpoint_id !== state.value.endpointId) ||
      (Boolean(item.effective_browser_kind) &&
        item.effective_browser_kind?.toLowerCase() !== state.value.browserKind?.toLowerCase()))
  );
}

const selectedSearchItemHasCrossTarget = computed(() => {
  const item = searchResults.value[selectedIndex.value];
  return Boolean(item && hasCrossBrowserTarget(item));
});

function targetBrowserLabel(item: PopupSearchItem): string {
  if (item.effective_browser_name) return item.effective_browser_name;
  if (item.effective_browser_kind) {
    return formatBrowserDisplayName(item.effective_browser_kind, item.effective_browser_kind, currentLang.value);
  }
  return t('目标浏览器');
}

async function openInTargetBrowser(
  item: PopupSearchItem,
  forceNewTab = false,
  incognito = false,
  explicitTargetEndpointId?: string | null,
  incognitoOverride?: boolean | null,
  userExplicitTarget = false
) {
  if (!item.url) return;
  if (!isSafeWebUrl(item.url)) {
    searchError.value = t('不支持打开此链接协议');
    return;
  }
  try {
    const resolvedTarget =
      explicitTargetEndpointId !== undefined
        ? explicitTargetEndpointId
        : (item.incognito_paused && !incognito ? null : (item.effective_endpoint_id ?? null));
    const res = await extApi.runtime.sendMessage({
      type: 'popup_open_in_target',
      url: item.url,
      bookmark_gid: item.gid,
      target_endpoint_id: resolvedTarget,
      user_explicit_target: userExplicitTarget,
      force_new_tab: forceNewTab,
      incognito,
      incognito_override: incognitoOverride !== undefined ? incognitoOverride : null,
      bypass_paused_guard: Boolean(incognito),
      via: 'popup',
    });
    if (res?.ok || res?.incognito_guard) {
      window.close();
    } else if (res?.error === 'pro_required') {
      openUpgrade('opener');
    } else {
      searchError.value = res?.error === 'timeout'
        ? t('打开结果尚未确认，请检查目标浏览器')
        : t('无法在目标浏览器打开，请重试');
    }
  } catch {
    searchError.value = t('无法在目标浏览器打开，请重试');
  }
}

async function searchWithDefaultEngine() {
  const q = query.value.trim();
  if (!q || webSearchPending.value) return;
  webSearchPending.value = true;
  searchError.value = null;
  const generation = searchGeneration;
  try {
    if (state.value.connectionState === 'online') {
      const result = await extApi.runtime.sendMessage({ type: 'popup_search_web_in_target', query: q });
      if (!result?.ok) {
        if (generation === searchGeneration) {
          searchError.value = result?.error === 'timeout'
            ? t('打开结果尚未确认，请检查目标浏览器')
            : t('无法在目标浏览器打开，请重试');
        }
        return;
      }
    } else if (extApi.search?.query) {
      await extApi.search.query({ text: q, disposition: 'NEW_TAB' });
    } else if (extApi.search?.search) {
      await extApi.search.search({ query: q });
    } else {
      await extApi.tabs.create({ url: `https://www.google.com/search?q=${encodeURIComponent(q)}` });
    }
    window.close();
  } catch {
    if (generation === searchGeneration) searchError.value = t('搜索失败，请重试');
  } finally {
    webSearchPending.value = false;
  }
}

async function saveOrUpdateCurrentPage() {
  if (!canSaveCurrentPage.value || isSaving.value) return;
  isSaving.value = true;
  saveFailed.value = false;
  newlySavedId.value = null;
  const wasNew = !existingBookmarkId.value;
  try {
    if (existingBookmarkId.value) {
      const original = (await extApi.bookmarks.get(existingBookmarkId.value))[0];
      if (!original) throw new Error(t('收藏已不存在'));
      const moved = Boolean(selectedFolderId.value && selectedFolderId.value !== original.parentId);
      if (moved) {
        await extApi.bookmarks.move(existingBookmarkId.value, { parentId: selectedFolderId.value });
      }
      try {
        if (activeTabTitle.value !== original.title) {
          await extApi.bookmarks.update(existingBookmarkId.value, { title: activeTabTitle.value });
        }
      } catch (error) {
        if (moved && original.parentId) {
          try {
            await extApi.bookmarks.move(existingBookmarkId.value, { parentId: original.parentId, index: original.index });
          } catch {
            const current = (await extApi.bookmarks.get(existingBookmarkId.value))[0];
            if (current?.parentId) selectedFolderId.value = String(current.parentId);
            throw new Error(t('标题更新失败，文件夹变更未能撤回，请检查当前收藏'));
          }
        }
        throw error;
      }
      saveBanner.value = t('已保存到浏览器，等待桌面端同步');
    } else {
      const created = await extApi.bookmarks.create({
        ...(selectedFolderId.value ? { parentId: selectedFolderId.value } : {}),
        title: activeTabTitle.value || activeTabUrl.value,
        url: activeTabUrl.value,
      });
      existingBookmarkId.value = String(created.id);
      newlySavedId.value = existingBookmarkId.value;
      saveBanner.value = t('已保存到浏览器，等待桌面端同步');
    }

    // Pro 在线同步保存打开方式（新增默认当前浏览器）与无痕偏好
    if (
      state.value.connectionState === 'online' &&
      isPro.value &&
      existingBookmarkId.value &&
      (wasNew || userEditedOpener.value || userEditedIncognito.value)
    ) {
      const shouldSetOpener = wasNew ? Boolean(selectedOpenerId.value) : userEditedOpener.value;
      const shouldSetIncog = userEditedIncognito.value;
      if (shouldSetOpener || shouldSetIncog) {
        void extApi.runtime.sendMessage({
          type: 'popup_set_bookmark_prefs',
          native_id: existingBookmarkId.value,
          url: activeTabUrl.value,
          default_endpoint_id: shouldSetOpener && selectedOpenerId.value ? selectedOpenerId.value : null,
          clear_default_endpoint: shouldSetOpener && !selectedOpenerId.value,
          incognito_mode: shouldSetIncog && incognitoChoice.value !== 'inherit' ? incognitoChoice.value : null,
          set_incognito_mode: shouldSetIncog,
        }).then(() => {
          userEditedOpener.value = false;
          userEditedIncognito.value = false;
          void refreshBookmarkPrefs();
        }).catch(() => {});
      }
    }
  } catch (e) {
    saveFailed.value = true;
    saveBanner.value = tf('保存失败：{0}', String(e));
  } finally {
    isSaving.value = false;
  }
}

async function deleteCurrentPageBookmark() {
  if (!existingBookmarkId.value || isSaving.value) return;
  isSaving.value = true;
  saveFailed.value = false;
  try {
    await extApi.bookmarks.remove(existingBookmarkId.value);
    existingBookmarkId.value = null;
    newlySavedId.value = null;
    userEditedOpener.value = false;
    userEditedIncognito.value = false;
    saveBanner.value = t('已从浏览器移除，等待桌面端同步');
  } catch (e) {
    saveFailed.value = true;
    saveBanner.value = tf('删除失败：{0}', String(e));
  } finally {
    isSaving.value = false;
  }
}

function acceptSuggestedFolder(sug: FolderSuggestionItem, autoSelect = false) {
  const mapped = sug.native_id && folderNodes.value.find((folder) => folder.id === sug.native_id);
  if (mapped) {
    selectedFolderId.value = mapped.id;
    selectedSuggestionGid.value = sug.gid;
    if (!autoSelect) userManuallyPickedFolder.value = true;
    saveBanner.value = null;
    return;
  }
  const normSugPath = sug.path.replace(/\s*\/\s*/g, ' › ');
  const matches = folderNodes.value.filter((o) => o.compactPath === normSugPath);
  if (matches.length === 1) {
    selectedFolderId.value = matches[0].id;
    selectedSuggestionGid.value = sug.gid;
    if (!autoSelect) userManuallyPickedFolder.value = true;
  } else if (!autoSelect) {
    saveFailed.value = true;
    saveBanner.value = t('无法确定推荐文件夹，请手动选择');
  }
}

async function enableTopSitesPermission() {
  try {
    const granted = await extApi.permissions.request({ permissions: ['topSites'] });
    if (granted) {
      await extApi.runtime.sendMessage({ type: 'popup_report_top_sites' });
      await refresh();
    }
  } catch {
    // ignore
  }
}

async function enableTabsPermission() {
  grantErrorMessage.value = null;
  try {
    const granted = await extApi.permissions.request({ permissions: ['tabs'] });
    const updated = await extApi.runtime.sendMessage({ type: 'popup_tabs_permission_changed' });
    if (updated) state.value = updated;
    if (granted) {
      showTabsExplainCard.value = false;
      tabsPromptDismissed.value = false;
      try {
        await extApi.storage.local.remove(['gogems_tabs_prompt_dismissed']);
      } catch {
        // ignore
      }
      grantResultMessage.value = t('已开启防重复打开：再次打开已打开的网站时将直接切换过去，不重复开新标签页。');
      void probeOpenTopSites();
      void probeOpenSearchResults();
    } else {
      showTabsExplainCard.value = false;
      tabsPromptDismissed.value = true;
      try {
        await extApi.storage.local.set({ gogems_tabs_prompt_dismissed: true });
      } catch {
        // ignore
      }
      grantErrorMessage.value = t('未授予权限，打开收藏时将保持新建标签页行为。后续可在 Gogems「设置 › 通用」重新主动开启。');
    }
  } catch {
    grantErrorMessage.value = t('当前浏览器暂不支持动态申请标签页权限，打开收藏时将保持新建标签页行为。');
  }
}

async function dismissTabsBanner() {
  showTabsExplainCard.value = false;
  tabsPromptDismissed.value = true;
  try {
    await extApi.storage.local.set({ gogems_tabs_prompt_dismissed: true });
  } catch {
    // ignore
  }
}

function finishWelcomeAndClose() {
  closeCurrentTab();
}

function confirmPairingAndSwitchDesktop() {
  openDesktopApp('pair-pending');
}

async function startPairing() {
  // FR-14 v0.7.8：配对流程不请求 tabs 权限，仅在用户主动启用防重复打开时按需解释并授权
  const res = await extApi.runtime.sendMessage({ type: 'start_pairing' });
  if (res) state.value = res;
}

function closeCurrentTab() {
  window.close();
}

async function reconnect() {
  const res = await extApi.runtime.sendMessage({ type: 'reconnect' });
  if (res) state.value = res;
}

async function repairPairing() {
  await extApi.runtime.sendMessage({ type: 'unpair' });
  const res = await extApi.runtime.sendMessage({ type: 'start_pairing' });
  if (res) state.value = res;
}

function openDesktopApp(route: 'open' | 'pair-pending' = 'open') {
  window.open(`gogems://${route}`, '_blank');
}

function revealCurrentBookmark() {
  window.open(`gogems://reveal?url=${encodeURIComponent(activeTabUrl.value)}`, '_blank');
}

const canSelfUninstall = canUninstallSelf();

function handleUninstallSelf() {
  void uninstallSelfExtension();
}

function handleKeydown(e: KeyboardEvent) {
  if (isGrantTabsMode || isWelcomeMode || folderPickerOpen.value) return;
  if (e.isComposing || e.keyCode === 229 || isSearchComposing.value) return;
  // FR-27 / V21：搜索框为空时用 ⌃1-8 / ⌘1-8（或非输入框焦点时按 1-8）直接打开对应常用网站（按住 ⌥ 强制新开），避免抢占在搜索框输入 12306/36kr 等数字开头词
  const digitCodeMatch = /^Digit([1-8])$/.exec(e.code || '');
  const digitNum = digitCodeMatch
    ? Number(digitCodeMatch[1])
    : e.key >= '1' && e.key <= '8'
      ? Number(e.key)
      : 0;
  if (state.value.paired && !isSearching.value && digitNum >= 1 && digitNum <= 8) {
    const activeEl = document.activeElement as HTMLElement | null;
    const inTextInput = Boolean(
      activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)
    );
    const hasTopSiteMod = e.ctrlKey || e.metaKey;
    if (hasTopSiteMod || !inTextInput) {
      const target = topEight.value[digitNum - 1];
      if (target) {
        e.preventDefault();
        void openTopSiteItem(target, { alt: e.altKey, shift: e.shiftKey });
        return;
      }
    }
  }

  if (isSearching.value) {
    if (e.key === 'Escape') {
      e.preventDefault();
      pendingPopupEnter = null;
      if (choosingBrowserIndex.value !== null) {
        choosingBrowserIndex.value = null;
        chooserIncognito.value = false;
        return;
      }
      query.value = '';
      return;
    }
    if (e.key === 'Tab') {
      if (choosingBrowserIndex.value !== null && e.shiftKey) {
        e.preventDefault();
        chooserIncognito.value = !chooserIncognito.value;
        return;
      }
      if (!e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && !webSearchSelected.value && availableBrowsers.value.length > 0) {
        e.preventDefault();
        toggleSearchBrowserChooser(selectedIndex.value);
        return;
      }
    }
    if (choosingBrowserIndex.value !== null && !e.metaKey && !e.ctrlKey) {
      const m = /^Digit([1-9])$/.exec(e.code || '');
      const n = m ? Number(m[1]) : 0;
      if (n >= 1 && n <= availableBrowsers.value.length) {
        const hit = searchResults.value[choosingBrowserIndex.value];
        const b = availableBrowsers.value[n - 1];
        if (hit && b) {
          e.preventDefault();
          void openSearchItemInBrowser(hit, b, { alt: e.altKey, shift: e.shiftKey });
          return;
        }
      }
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      pendingPopupEnter = null;
      choosingBrowserIndex.value = null;
      chooserIncognito.value = false;
      const count = searchResults.value.length + 1;
      const step = e.key === 'ArrowUp' ? -1 : 1;
      selectedIndex.value = (selectedIndex.value + step + count) % count;
      searchInputRef.value?.focus({ preventScroll: true });
      resultListRef.value?.children[selectedIndex.value]?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      if (e.target instanceof HTMLButtonElement && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) return;
      e.preventDefault();
      if (searchLoading.value) {
        pendingPopupEnter = {
          query: query.value.trim(),
          metaOrCtrl: e.metaKey || e.ctrlKey,
          alt: e.altKey,
          shift: e.shiftKey,
        };
        return;
      }
      executePopupEnter(e.metaKey || e.ctrlKey, e.altKey, e.shiftKey);
    }
  }
}

const syncFooterText = computed(() => {
  if (state.value.pausedByPlan) return t('已暂停：免费版限 2 个');
  if (state.value.connectionState !== 'online') {
    if (state.value.connectionState === 'held' && state.value.holdInfo) {
      return tf('同步已拦截（{0} 条）', state.value.holdInfo.count);
    }
    return state.value.pendingCount > 0
      ? tf('待发 {0} 条', state.value.pendingCount)
      : t('桌面端未连接');
  }
  const st = state.value.syncStatus;
  if (st) {
    if (
      st.phase === 'reading_tree' ||
      st.phase === 'importing' ||
      st.phase === 'pushing' ||
      st.phase === 'verifying'
    ) {
      return st.total > 0 ? tf('正在同步 {0} / {1}…', st.done, st.total) : t('正在同步…');
    }
    if (st.phase === 'waiting_merge_confirm') {
      return t('检测到已有收藏，请在 Gogems 确认合并预览');
    }
    if (st.reconcileState === 'mismatch' && st.diffCount > 0) {
      return tf('存在差异（差 {0} 项）', st.diffCount);
    }
    if (st.reconcileState === 'matched' && st.bookmarkCount > 0) {
      return tf('已同步 · {0} 个收藏一致', st.bookmarkCount);
    }
  }
  return tf('已同步 · {0}', formatTime(state.value.lastSyncAt));
});

const syncDotClass = computed(() => {
  if (state.value.pausedByPlan) return 'held';
  if (state.value.connectionState !== 'online') return state.value.connectionState;
  const st = state.value.syncStatus;
  if (
    st?.phase === 'reading_tree' ||
    st?.phase === 'importing' ||
    st?.phase === 'pushing' ||
    st?.phase === 'verifying'
  ) {
    return 'syncing';
  }
  if (st?.phase === 'waiting_merge_confirm' || st?.reconcileState === 'mismatch') {
    return 'held';
  }
  return 'online';
});

function formatTime(ts: number | null): string {
  if (!ts) return t('尚未同步');
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

onMounted(() => {
  extApi.runtime.onMessage.addListener(onRuntimeMessage);
  window.addEventListener('keydown', handleKeydown);
  // 首屏并行直读 storage.local 预填配对态、语言与常用网站，避免闪现未配对引导卡
  void extApi.storage.local
    .get([
      'gogems_token',
      'gogems_endpoint_id',
      'gogems_browser_kind',
      'gogems_browser_name',
      'gogems_top_sites_cache',
      'gogems_language',
      'gogems_tabs_prompt_dismissed',
    ])
    .then((d: Record<string, unknown>) => {
      if (d?.gogems_token) state.value.paired = true;
      if (typeof d?.gogems_endpoint_id === 'string') state.value.endpointId = d.gogems_endpoint_id;
      if (typeof d?.gogems_browser_kind === 'string' && d.gogems_browser_kind) {
        state.value.browserKind = d.gogems_browser_kind;
      }
      if (typeof d?.gogems_browser_name === 'string' && d.gogems_browser_name) {
        state.value.browserName = d.gogems_browser_name;
      }
      if (Array.isArray(d?.gogems_top_sites_cache) && state.value.topSites.length === 0) {
        state.value.topSites = d.gogems_top_sites_cache as CachedTopSite[];
      }
      if (typeof d?.gogems_language === 'string' && d.gogems_language) {
        applyExtLanguage(d.gogems_language);
      }
      if (d?.gogems_tabs_prompt_dismissed === true) tabsPromptDismissed.value = true;
    })
    .catch(() => {});
  void refresh();
  void loadCurrentTabAndFolders();
  searchInputRef.value?.focus();
});

onUnmounted(() => {
  ++bookmarkStatusGeneration;
  if (bookmarkStatusTimer) clearTimeout(bookmarkStatusTimer);
  extApi.runtime.onMessage.removeListener(onRuntimeMessage);
  window.removeEventListener('keydown', handleKeydown);
});
</script>

<template>
  <section v-if="state.syncBlock" class="popup blocked" aria-live="polite">
    <strong>{{ displayBrowserName }} · Gogems</strong>
    <p v-if="state.syncBlock === 'unverified_browser'">{{ t('此浏览器暂不支持同步，请使用 HTML 导入导出。') }}</p>
    <p v-else-if="state.syncBlock === 'connection_paused'">{{ t('请先在 Gogems 中恢复同步。') }}</p>
    <p v-else>{{ t('无法读取完整收藏夹，请检查书签权限后重连。') }}</p>
    <button v-if="state.syncBlock !== 'unverified_browser'" class="btn" @click="reconnect">{{ t('重连') }}</button>
  </section>
  <!-- 独立授权页模式（?grant=tabs，从桌面端「设置 › 通用」一键唤起完成 MV3 单键手势授权） -->
  <div v-else-if="isGrantTabsMode" class="grant-page">
    <div class="grant-card">
      <div class="grant-title">{{ tf('在 {0} 中开启「防重复打开标签页」', displayBrowserName) }}</div>
      <p class="subtitle">
        {{ tf('开启后，当你从 Gogems 全局搜索、主窗口或扩展弹窗打开一个已经在 {0} 打开的网站时，会直接切到已有标签页（不刷新页面），不再重复开出新标签页。', displayBrowserName) }}
      </p>
      <p class="hint">
        {{ browserTabsPromptHint }}
      </p>
      <p v-if="state.hasTabsPermission || grantResultMessage" class="ok-tip">
        {{ grantResultMessage ?? t('当前浏览器已授予防重复打开权限，可以直接关闭此页面。') }}
      </p>
      <p v-if="grantErrorMessage" class="error">{{ grantErrorMessage }}</p>
      <div class="actions">
        <button
          v-if="!state.hasTabsPermission"
          class="btn primary"
          @click="enableTabsPermission"
        >
          {{ t('授权防重复打开') }}
        </button>
        <button class="btn" @click="closeCurrentTab">{{ t('关闭页面') }}</button>
      </div>
    </div>
  </div>

  <!-- 首次安装自动弹出的欢迎与配对页（?welcome=1，解决扩展默认藏在 🧩 菜单找不到入口的问题） -->
  <div v-else-if="isWelcomeMode" class="grant-page">
    <div class="grant-card">
      <div class="grant-title">{{ tf('Gogems 已安装到 {0}', displayBrowserName) }}</div>

      <template v-if="state.paired">
        <p v-if="state.pausedByPlan" class="subtitle">{{ t('已暂停：免费版限 2 个') }}</p>
        <p v-else-if="state.connectionState === 'online'" class="ok-tip">{{ t('已与本机 Gogems 桌面端完成配对，书签双向同步已就绪。') }}</p>
        <p v-else class="subtitle">{{ t('已完成配对，正在连接桌面端…') }}</p>
        <div class="pin-guide">
          <strong>{{ t('顺手固定到工具栏：') }}</strong>{{ t('点击浏览器右上角扩展图标（🧩），将「Gogems」固定显示，随时一键收藏当前网页。') }}
        </div>
        <div class="actions">
          <button
            class="btn primary"
            @click="finishWelcomeAndClose"
          >
            {{ t('完成并关闭此页') }}
          </button>
        </div>
      </template>

      <template v-else-if="state.connectionState === 'pairing'">
        <p class="subtitle">
          {{ t('已连上本机 Gogems！请切回 Gogems 桌面端点击「允许」即可开始同步。') }}
        </p>
        <div class="pin-guide">
          {{ t('提示：点击浏览器右上角扩展菜单（🧩）可将 Gogems 固定到工具栏。') }}
        </div>
        <div class="actions">
          <button
            class="btn primary"
            @click="confirmPairingAndSwitchDesktop"
          >
            {{ t('切回 Gogems 确认') }}
          </button>
        </div>
      </template>

      <template v-else>
        <p class="subtitle">
          {{ t('请确认本机已运行 Gogems 桌面应用，然后点击下方按钮发起连接。') }}
        </p>
        <p v-if="state.lastError" class="error">{{ t(state.lastError) }}</p>
        <div class="pin-guide">
          {{ t('提示：浏览器默认把新装扩展收在右上角 🧩 菜单中，固定后可随时收藏当前页。') }}
        </div>
        <div class="actions">
          <button class="btn primary" @click="startPairing">{{ t('连接本机 Gogems') }}</button>
          <button class="btn" @click="openDesktopApp('open')">{{ t('打开 Gogems 桌面端') }}</button>
        </div>
      </template>
    </div>
  </div>

  <div v-else class="popup" :class="{ searching: isSearching }">
    <header class="popup-header">
      <img src="/icons/icon-32.png" width="24" height="24" alt="" />
      <strong class="brand-name">Gogems</strong>
      <span
        class="header-pill"
        :class="{
          paused: state.pausedByPlan,
          online: state.connectionState === 'online' && !state.pausedByPlan,
        }"
      >
        <span v-if="state.connectionState === 'online' && !state.pausedByPlan" class="pill-dot"></span>
        <template v-if="state.pausedByPlan">{{ t('已暂停：免费版限 2 个') }}</template>
        <template v-else-if="state.connectionState === 'online'">
          {{ connectedBrowserCount > 0 ? tf('已连接 · {0} 个浏览器', connectedBrowserCount) : t('已连接') }}
        </template>
        <template v-else>{{ t('未连接') }}</template>
      </span>
      <button class="header-open-btn" :title="t('打开 Gogems')" @click="openDesktopApp('open')">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M15 3h6v6" />
          <path d="M10 14 21 3" />
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
        </svg>
      </button>
    </header>
    <!-- 顶部搜索框（FR-23：始终可用，桌面端离线自动退化本地检索） -->
    <div class="search-bar">
      <svg class="search-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="11" cy="11" r="7.5" />
        <path d="m20 20-3.6-3.6" />
      </svg>
      <input
        ref="searchInputRef"
        v-model="query"
        class="search-input"
        type="search"
        :placeholder="t('搜索全部收藏（⌃1-8 打开常用网站）')"
        @compositionstart="isSearchComposing = true"
        @compositionend="onSearchCompositionEnd"
      />
      <button v-if="query" type="button" class="search-clear-btn" :title="t('清空')" @click="query = ''">✕</button>
    </div>

    <!-- 未配对引导（FR-02 v0.6.2 方案 A：免校验码单键确认；stateLoaded 门控避免首屏闪现） -->
    <section v-if="stateLoaded && !state.paired && !isSearching" class="card">
      <template v-if="state.connectionState === 'pairing'">
        <p class="subtitle">{{ t('已发起连接请求，请在 Gogems 桌面端点击「允许」') }}</p>
        <p class="hint">
          {{ tf('通道：{0}', state.target === 'firefox' ? 'Native Messaging' : t('本机 WebSocket (127.0.0.1)')) }}
        </p>
        <div class="actions">
          <button class="btn primary" @click="openDesktopApp('pair-pending')">{{ t('切回 Gogems 确认') }}</button>
        </div>
      </template>
      <template v-else>
        <p class="subtitle">{{ t('尚未与 Gogems 桌面端配对') }}</p>
        <p class="hint">
          {{ t('配对仅用于在本机与 Gogems 桌面端同步收藏夹，不会在此步骤请求额外标签页权限。') }}
        </p>
        <p v-if="state.lastError" class="error">{{ t(state.lastError) }}</p>
        <div class="actions">
          <button class="btn primary" @click="startPairing">{{ t('开始配对') }}</button>
          <button class="btn" @click="openDesktopApp('open')">{{ t('打开 Gogems') }}</button>
        </div>
      </template>
    </section>

    <!-- 搜索结果视图（FR-23） -->
    <section v-if="isSearching" class="results-box">
      <div v-if="offlineSearchFallback" class="offline-tip">
        {{ t('桌面端未运行，当前使用本浏览器收藏检索（语义检索需要 Gogems 运行）') }}
      </div>
      <div v-if="searchLoading && searchResults.length === 0" class="empty-search">{{ t('搜索中…') }}</div>
      <div v-else-if="!searchLoading && searchError" class="error">{{ searchError }}</div>
      <div v-else-if="!searchLoading && searchResults.length === 0" class="empty-search">
        <p>{{ tf('没有找到「{0}」相关收藏', query) }}</p>
      </div>
      <div v-if="searchResults.length" ref="resultListRef" class="result-list">
        <div
          v-for="(item, idx) in searchResults"
          :key="item.gid"
          class="result-group"
        >
          <div
            role="button"
            tabindex="0"
            class="result-row"
            :class="{ active: idx === selectedIndex }"
            @mousemove="selectedIndex = idx"
            @focusin="selectedIndex = idx"
            @keydown.space.prevent="(e) => item.url && openSearchItem(item, { metaOrCtrl: e.metaKey || e.ctrlKey, alt: e.altKey, shift: e.shiftKey })"
            @click="(e) => item.url && openSearchItem(item, { metaOrCtrl: e.metaKey || e.ctrlKey, alt: e.altKey, shift: e.shiftKey })"
          >
            <span class="site-favicon"><span>{{ item.title.slice(0, 1).toUpperCase() }}</span><img v-if="item.url && !item.effective_incognito && !item.incognito_paused && faviconUrl(item.url)" :src="faviconUrl(item.url)" alt="" @error="hideMissingFavicon" /></span>
            <div class="res-main">
              <div class="res-title-row">
                <span class="res-title">{{ item.title }}</span>
                <span v-if="item.effective_incognito" class="incog-badge">{{ t('无痕') }}</span>
                <span v-else-if="item.incognito_paused" class="incog-paused-badge">{{ t('无痕已暂停') }}</span>
                <span v-if="item.semantic_match" class="sem-badge">{{ t('语义') }}</span>
                <span v-if="!item.effective_incognito && openSearchGids.has(item.gid)" class="open-badge">{{ t('已打开') }}</span>
              </div>
              <div class="res-meta">{{ item.domain }} · {{ item.folder_path === '本浏览器收藏' ? t('本浏览器收藏') : item.folder_path }}</div>
              <div v-if="item.semantic_match && item.snippet" class="res-snippet">{{ item.snippet }}</div>
            </div>
            <button
              v-if="hasCrossBrowserTarget(item)"
              type="button"
              class="target-open-btn"
              :title="tf('按默认打开方式：在 {0} 中打开 (⌘↩)', targetBrowserLabel(item))"
              @click.stop="(e) => openInTargetBrowser(item, e.altKey, e.shiftKey)"
            >
              <img v-if="browserIcons[(item.effective_browser_kind || '').toLowerCase()]" :src="browserIcons[(item.effective_browser_kind || '').toLowerCase()]" alt="" width="13" height="13" />
              <span>{{ targetBrowserLabel(item) }}</span>
              <span class="arrow">↗</span>
            </button>
            <button
              v-if="state.connectionState === 'online' && availableBrowsers.length > 0 && item.url"
              type="button"
              class="row-switch-btn"
              :class="{ open: choosingBrowserIndex === idx }"
              :title="t('切换浏览器或无痕打开 (Tab)')"
              @click.stop="toggleSearchBrowserChooser(idx)"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          </div>
          <!-- 行内「Tab 换浏览器 + 本次无痕开关 (⇧Tab)」快捷芯片栏 -->
          <div v-if="choosingBrowserIndex === idx && availableBrowsers.length > 0" class="chooser-bar">
            <button
              type="button"
              role="switch"
              :aria-checked="chooserIncognito"
              class="chooser-chip incog-toggle"
              :class="{ on: chooserIncognito }"
              :title="t('切换本次以无痕模式打开 (⇧Tab)')"
              @click.stop="chooserIncognito = !chooserIncognito"
            >
              <svg width="11.5" height="11.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6.5 10.2 8.5 4.4h7l2 5.8H6.5ZM2.5 10.2h19v2h-19v-2Z" />
                <circle cx="7.4" cy="16.7" r="3" fill="none" stroke="currentColor" stroke-width="2" />
                <circle cx="16.6" cy="16.7" r="3" fill="none" stroke="currentColor" stroke-width="2" />
                <path d="M10.4 16.7h3.2" stroke="currentColor" stroke-width="1.8" />
              </svg>
              <span>{{ t('无痕') }}</span>
              <span class="chooser-switch" :class="{ on: chooserIncognito }" aria-hidden="true">
                <span class="chooser-thumb"></span>
              </span>
            </button>
            <span class="chooser-sep" aria-hidden="true"></span>
            <button
              v-for="(b, bi) in availableBrowsers"
              :key="b.id"
              type="button"
              class="chooser-chip"
              :class="{
                locked: !isPro && b.paused_by_plan,
                disabled: chooserIncognito && !b.supports_incognito,
                incog: chooserIncognito && b.supports_incognito && (isPro || !b.paused_by_plan),
              }"
              :disabled="chooserIncognito && !b.supports_incognito"
              :title="!isPro && b.paused_by_plan
                ? t('该浏览器同步已暂停，点击升级 Pro 解锁全量浏览器分流')
                : chooserIncognito && !b.supports_incognito
                  ? tf('{0} 不支持由外部启动无痕窗口', b.display_name)
                  : chooserIncognito
                    ? tf('用 {0} 无痕打开', b.display_name)
                    : tf('用 {0} 打开', b.display_name)"
              @click.stop="(e) => openSearchItemInBrowser(item, b, { alt: e.altKey, shift: e.shiftKey })"
            >
              <img v-if="browserIcons[b.browser_kind.toLowerCase()]" :src="browserIcons[b.browser_kind.toLowerCase()]" alt="" width="13" height="13" />
              <span>{{ b.display_name }}</span>
              <span v-if="!isPro && b.paused_by_plan" class="chip-lock" aria-hidden="true">🔒</span>
              <span v-else-if="chooserIncognito && !b.supports_incognito" class="chip-warn">{{ t('不支持') }}</span>
              <kbd v-else-if="bi < 9">{{ bi + 1 }}</kbd>
            </button>
          </div>
        </div>
      </div>
      <button
        type="button"
        class="web-search-row"
        :class="{ active: webSearchSelected }"
        :disabled="webSearchPending"
        @mousemove="selectedIndex = searchResults.length"
        @focus="selectedIndex = searchResults.length"
        @click="searchWithDefaultEngine"
      >
        <span class="web-search-label">{{
          webSearchPending ? t('搜索中…')
            : state.connectionState === 'online'
              ? tf('在默认浏览器中搜索「{0}」', query.trim())
              : tf('用浏览器默认搜索引擎搜索「{0}」', query.trim())
        }}</span>
        <kbd v-if="webSearchSelected || selectedIndex === 0" aria-hidden="true">{{ webSearchSelected ? '↩' : '↑' }}</kbd>
      </button>
      <div v-if="searchResults.length" class="search-kbd-hint">
        <template v-if="choosingBrowserIndex !== null">
          <span>{{ t('⇧Tab 切换无痕') }}</span>
          <span>{{ t('1–9 选择浏览器') }}</span>
          <span>{{ t('Esc 收起') }}</span>
        </template>
        <template v-else>
          <span>{{ webSearchSelected ? t('↩ 网页搜索') : selectedSearchItemIsOpen ? t('↩ 切换') : t('↩ 当前浏览器打开') }}</span>
          <template v-if="!webSearchSelected">
            <span>{{ t('⇧↩ 无痕') }}</span>
            <span>{{ t('⌥↩ 新开') }}</span>
            <span v-if="state.connectionState === 'online' && availableBrowsers.length > 0">{{ t('Tab 换浏览器') }}</span>
            <span v-else-if="selectedSearchItemHasCrossTarget">{{ t('⌘↩ 默认浏览器') }}</span>
          </template>
        </template>
      </div>
    </section>

    <!-- 1. 常用网站前 8 项（对齐原型洁净图标托盘，保留 ⌃1-8 / ⇧ 无痕 / ⌥ 新开） -->
    <section v-if="!isSearching && state.paired" class="section">
      <div class="sec-head">
        <span>{{ t('常用网站') }}</span>
        <button
          v-if="state.topSitesAutoRecommend && !state.hasTopSitesPermission"
          class="link-btn"
          :title="t('只读取浏览器新标签页上的常去网站，不读浏览记录')"
          @click="enableTopSitesPermission"
        >
          {{ t('开启常去推荐') }}
        </button>
        <span v-else class="sec-sub-hint">{{ t('绿点为已打开 · ⇧ 无痕 · ⌥ 新开') }}</span>
      </div>
      <div v-if="topEight.length === 0" class="muted">
        {{ t('暂无常用网站，可在 Gogems「常用网站」页固定常用入口。') }}
      </div>
      <div v-else class="top-grid">
        <button
          v-for="(site, idx) in topEight"
          :key="site.id"
          class="top-tile"
          :title="site.effective_incognito
            ? tf('{0}（⌃{1} · 默认无痕打开，不计入常用网站热度）', site.title, idx + 1)
            : site.incognito_paused
              ? tf('{0}（⌃{1} · 无痕规则已暂停，点击确认，⇧+点击本次无痕打开）', site.title, idx + 1)
              : openTopSiteIds.has(site.id)
                ? tf('{0}（⌃{1} · 已打开，点击切换，⌥+点击新开，⇧+点击无痕）', site.title, idx + 1)
                : tf('{0}（⌃{1} · 点击打开，⇧+点击无痕，⌥+点击新开）', site.title, idx + 1)"
          @click="(e) => openTopSiteItem(site, { alt: e.altKey, shift: e.shiftKey })"
        >
          <span class="tile-plate" :class="{ incognito: site.effective_incognito }">
            <span v-if="site.effective_incognito" class="tile-badge-incog" :title="t('默认无痕打开')">
              <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6.5 10.2 8.5 4.4h7l2 5.8H6.5ZM2.5 10.2h19v2h-19v-2Z" />
                <circle cx="7.4" cy="16.7" r="3" fill="none" stroke="currentColor" stroke-width="2.2" />
                <circle cx="16.6" cy="16.7" r="3" fill="none" stroke="currentColor" stroke-width="2.2" />
                <path d="M10.4 16.7h3.2" stroke="currentColor" stroke-width="2" />
              </svg>
            </span>
            <span v-else-if="site.incognito_paused" class="tile-badge-paused" :title="t('无痕已暂停')">
              <svg width="8.5" height="8.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="4" y="11" width="16" height="10" rx="2" />
                <path d="M8 11V7a4 4 0 0 1 8 0v4" />
              </svg>
            </span>
            <span v-else-if="openTopSiteIds.has(site.id)" class="tile-open-dot" :title="t('已打开')"></span>
            <span class="tile-mono">{{ site.title.slice(0, 1).toUpperCase() }}</span>
            <img v-if="!site.effective_incognito && !site.incognito_paused && faviconUrl(site.url)" :src="faviconUrl(site.url)" alt="" @error="hideMissingFavicon" />
          </span>
          <span class="tile-title">{{ site.title }}</span>
        </button>
      </div>
    </section>

    <!-- 未授予 tabs 可选权限时的按需说明与授权入口（FR-14 v0.7.8：先解释再手势授权，拒绝/关闭后不再重复打扰） -->
    <div
      v-if="!isSearching && state.paired && state.reuseOpenTab && !state.hasTabsPermission && !tabsPromptDismissed && !showTabsExplainCard"
      class="tabs-grant-banner"
    >
      <span>{{ t('开启「防重复打开」：已打开的网站直接切换') }}</span>
      <div class="tabs-grant-actions">
        <button class="link-btn" @click="showTabsExplainCard = true">{{ t('开启') }}</button>
        <button class="link-btn muted-link" :title="t('暂不开启')" @click="dismissTabsBanner">✕</button>
      </div>
    </div>
    <section
      v-if="!isSearching && state.paired && !state.hasTabsPermission && showTabsExplainCard"
      class="card tabs-explain-card"
    >
      <div class="sec-head">
        <strong>{{ t('开启「切换到已打开标签页」') }}</strong>
      </div>
      <p class="hint">{{ browserTabsPromptHint }}</p>
      <p v-if="grantErrorMessage" class="error">{{ grantErrorMessage }}</p>
      <div class="actions">
        <button class="btn primary" @click="enableTabsPermission">{{ t('继续并授权') }}</button>
        <button class="btn" @click="dismissTabsBanner">{{ t('暂不开启') }}</button>
      </div>
    </section>

    <!-- 2. 收藏当前页 / 已收藏编辑（原型名片式头部 + 保留树形路径选择与下方全量推荐 + 默认收起打开方式与无痕） -->
    <section v-if="!isSearching && loadingPage" class="card muted">{{ t('正在读取当前页面…') }}</section>
    <section v-if="!isSearching && !loadingPage && canSaveCurrentPage" class="save-section">
      <div class="sec-head">
        <span>{{ existingBookmarkId ? t('当前页已收藏') : t('收藏当前页') }}</span>
        <span v-if="saveBanner" :class="saveFailed ? 'error' : 'ok-tip'">{{ saveBanner }}</span>
      </div>
      <div class="card save-card">
        <!-- 原型名片式页头：网站图标 + 无框可原地编辑粗体标题 + 域名 -->
        <div class="page-hero">
          <span class="page-favicon">
            <span class="page-mono">{{ (activeTabTitle || activeTabHost).slice(0, 1).toUpperCase() }}</span>
            <img v-if="activeTabUrl && !activeTabIsIncognito && !effectiveIncognitoOn && !bookmarkPrefs?.incognito_paused && faviconUrl(activeTabUrl)" :src="faviconUrl(activeTabUrl)" alt="" @error="hideMissingFavicon" />
          </span>
          <div class="page-meta">
            <input
              v-model="activeTabTitle"
              class="page-title-input"
              type="text"
              :title="t('点击修改名称')"
              :placeholder="t('收藏标题')"
              @keydown.enter="(e) => { if (!e.isComposing) { e.preventDefault(); void saveOrUpdateCurrentPage(); } }"
            />
            <div class="page-domain">{{ activeTabHost }}</div>
          </div>
        </div>

        <!-- 保持现有树形路径选择控件（新收藏自动默认首个推荐路径） -->
        <FolderTreePicker
          v-model="selectedFolderId"
          :folders="folderNodes"
          @update:model-value="() => { selectedSuggestionGid = null; userManuallyPickedFolder = true; }"
          @open-change="folderPickerOpen = $event"
          @create-folder="handleCreateFolder"
        />

        <!-- 下方展示所有推荐路径胶囊 -->
        <div v-if="suggestedFolders.length > 0 && !existingBookmarkId" class="suggest-row">
          <button
            v-for="(sug, si) in suggestedFolders"
            :key="sug.gid"
            type="button"
            class="chip"
            :class="{ active: isSuggestionSelected(sug) }"
            :title="sug.reason"
            @click="acceptSuggestedFolder(sug)"
          >
            <span v-if="si === 0" class="chip-spark" aria-hidden="true">✦</span>
            <span>{{ sug.title }}</span>
          </button>
        </div>
        <p v-if="selectedSuggestion && !existingBookmarkId" class="suggest-reason">{{ selectedSuggestion.reason }}</p>

        <!-- 默认收起的「打开方式与无痕设置」折叠行 -->
        <div v-if="state.connectionState === 'online'" class="prefs-disclosure">
          <button
            type="button"
            class="prefs-toggle-row"
            :aria-expanded="prefsExpanded"
            @click="prefsExpanded = !prefsExpanded"
          >
            <span class="prefs-toggle-label">{{ t('打开方式与无痕') }}</span>
            <span class="prefs-summary">
              <span class="prefs-summary-text">{{ prefsSummaryOpener }}</span>
              <span v-if="effectiveIncognitoOn" class="incog-badge">{{ t('无痕') }}</span>
              <span v-else-if="!isPro && bookmarkPrefs?.incognito_paused" class="incog-paused-badge">{{ t('无痕已暂停') }}</span>
              <svg class="prefs-chev" :class="{ open: prefsExpanded }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </span>
          </button>

          <div v-if="prefsExpanded" class="prefs-body">
            <!-- 1. 默认打开方式 -->
            <div class="prefs-item">
              <span class="prefs-item-label">{{ t('默认打开浏览器') }}</span>
              <template v-if="isPro">
                <select
                  class="prefs-select"
                  :value="selectedOpenerId"
                  @change="(e) => { selectedOpenerId = (e.target as HTMLSelectElement).value; userEditedOpener = true; }"
                >
                  <option value="">{{ folderOpenerLabel }}</option>
                  <option v-for="b in availableBrowsers" :key="b.id" :value="b.id">
                    {{ b.id === state.endpointId ? tf('{0}（当前）', b.display_name) : b.display_name }}
                  </option>
                </select>
              </template>
              <button
                v-else
                type="button"
                class="prefs-locked-btn"
                :title="t('单条独立指定打开浏览器需 Pro 解锁，点击升级解锁')"
                @click="openUpgrade('opener')"
              >
                <span class="prefs-locked-val">{{ prefsSummaryOpener }}</span>
                <span class="pro-pill">PRO</span>
              </button>
            </div>

            <!-- 2. 默认以无痕模式打开（与桌面端一致的单开关 + Pro 徽章） -->
            <div
              class="prefs-incog-row"
              :class="{ on: effectiveIncognitoOn, locked: !isPro }"
              :title="!isPro ? t('默认以无痕模式打开需 Pro 解锁，点击升级解锁（免费版可用 ⇧+点击 / Tab 切换单次无痕）') : undefined"
              @click="toggleBookmarkIncognito"
            >
              <svg class="prefs-incog-ico" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M6.5 10.2 8.5 4.4h7l2 5.8H6.5ZM2.5 10.2h19v2h-19v-2Z" />
                <circle cx="7.4" cy="16.7" r="3" fill="none" stroke="currentColor" stroke-width="2" />
                <circle cx="16.6" cy="16.7" r="3" fill="none" stroke="currentColor" stroke-width="2" />
                <path d="M10.4 16.7h3.2" stroke="currentColor" stroke-width="1.8" />
              </svg>
              <span class="prefs-incog-title">
                {{ t('默认以无痕模式打开') }}
                <span v-if="incognitoIsInherited" class="prefs-inherit-tag">{{ t('· 继承') }}</span>
              </span>
              <span v-if="!isPro" class="pro-pill">PRO</span>
              <span class="mini-switch" :class="{ on: effectiveIncognitoOn }" role="switch" :aria-checked="effectiveIncognitoOn">
                <span class="mini-thumb"></span>
              </span>
            </div>
            <p v-if="effectiveIncognitoOn && !effectiveTargetSupportsIncognito" class="prefs-warn">
              {{ t('当前所选浏览器不支持由外部启动无痕窗口，请改选 Chrome / Edge / Firefox') }}
            </p>
          </div>
        </div>

        <div v-if="existingBookmarkId && bookmarkSyncItems.length" class="bookmark-sync-status">
          <span v-for="item in bookmarkSyncItems" :key="item.id" :title="item.name">
            <img v-if="browserIcons[item.kind.toLowerCase()]" :src="browserIcons[item.kind.toLowerCase()]" alt="" width="14" height="14" />
            {{ item.name }} · {{ bookmarkSyncLabel(item.phase) }}
          </span>
        </div>
        <p v-else-if="existingBookmarkId" class="muted">{{ state.connectionState === 'online' ? t('正在确认同步状态…') : t('桌面端未连接，等待同步') }}</p>

        <div class="actions">
          <button class="btn primary save-cta" :disabled="isSaving" @click="saveOrUpdateCurrentPage">
            {{ isSaving ? t('保存中…') : existingBookmarkId ? t('保存修改') : tf('收藏到「{0}」', folderNodes.find(folder => folder.id === selectedFolderId)?.title || t('书签栏')) }}
          </button>
          <button v-if="existingBookmarkId" class="btn danger" :disabled="isSaving" @click="deleteCurrentPageBookmark">
            {{ newlySavedId === existingBookmarkId ? t('撤销') : t('移除') }}
          </button>
          <button v-if="existingBookmarkId" class="btn ghost-btn" @click="revealCurrentBookmark">{{ t('在 Gogems 中查看') }}</button>
        </div>
      </div>
    </section>

    <!-- 3. 拦截提醒 / 待合并确认提醒（如有） -->
    <div v-if="state.connectionState === 'held' && state.holdInfo" class="hold-banner">
      <strong>{{ tf('同步已拦截（{0} 条）', state.holdInfo.count) }}</strong>
      <button class="link-btn" @click="openDesktopApp('open')">{{ t('前往处理') }}</button>
    </div>
    <div v-else-if="state.syncStatus?.phase === 'waiting_merge_confirm'" class="hold-banner">
      <strong>{{ t('检测到已有收藏，请在 Gogems 确认合并预览') }}</strong>
      <button class="link-btn" @click="openDesktopApp('open')">{{ t('前往确认') }}</button>
    </div>

    <!-- 4. 未连接时的扩展自卸载轻入口（用户直接卸载桌面端后的体面清理途径） -->
    <div
      v-if="!isSearching && state.connectionState === 'disconnected' && canSelfUninstall"
      class="uninstall-hint-row"
    >
      <span class="muted">{{ t('已卸载 Gogems？') }}</span>
      <button type="button" class="link-btn muted-link" @click="handleUninstallSelf">
        {{ t('移除此扩展') }}
      </button>
    </div>

    <!-- 5. 底部同步状态栏（FR-23 / v0.6.3） -->
    <footer class="footer">
      <div class="foot-left">
        <span class="dot" :class="syncDotClass"></span>
        <span class="foot-text" :title="state.lastError ? t(state.lastError) : formatTime(state.lastSyncAt)">{{ syncFooterText }}</span>
      </div>
      <div class="foot-right">
        <button v-if="state.paired && state.connectionState !== 'online'" class="link-btn" @click="reconnect">
          {{ t('重连') }}
        </button>
        <button v-if="state.paired && state.connectionState !== 'online'" class="link-btn muted-link" @click="repairPairing">
          {{ t('重新配对') }}
        </button>
        <button class="link-btn" @click="openDesktopApp('open')">{{ t('打开 Gogems') }}</button>
      </div>
    </footer>
  </div>
</template>

<style>
.popup.blocked { display: grid; gap: 12px; padding: 16px; line-height: 1.5; max-height: 560px; overflow-y: auto; }

:root {
  color-scheme: light dark;
  --gg-accent: #5856d6;
  --gg-accent-text: #5856d6;
  --gg-incog: #7c3aed;
  --gg-incog-text: #6d28d9;
  --gg-incog-bg: rgba(124, 58, 237, 0.11);
  --gg-incog-border: rgba(124, 58, 237, 0.28);
  --gg-plate: #ffffff;
  --gg-card: #f6f6f8;
  --gg-border: rgba(0, 0, 0, 0.09);
  --gg-surface: #ffffff;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'PingFang SC', sans-serif;
}
@media (prefers-color-scheme: dark) {
  :root {
    --gg-accent: #6361e8;
    --gg-accent-text: #9a98ff;
    --gg-incog: #8b5cf6;
    --gg-incog-text: #a78bfa;
    --gg-incog-bg: rgba(124, 58, 237, 0.22);
    --gg-incog-border: rgba(167, 139, 250, 0.36);
    --gg-plate: #ebebf0;
    --gg-card: rgba(255, 255, 255, 0.06);
    --gg-border: rgba(255, 255, 255, 0.12);
    --gg-surface: #1e1e20;
  }
}
body {
  margin: 0;
  min-width: 368px;
  background: var(--gg-surface);
  color: CanvasText;
}
.popup {
  width: 368px;
  box-sizing: border-box;
  padding: 13px 14px 12px;
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.popup-header { display: flex; align-items: center; gap: 8px; }
.brand-name { font-size: 14px; font-weight: 700; letter-spacing: -0.01em; }
.header-pill {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 20px;
  padding: 0 8px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 500;
  max-width: 200px;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  background: rgba(128, 128, 128, 0.14);
  color: GrayText;
}
.header-pill.online {
  background: rgba(40, 200, 64, 0.14);
  color: #1e8e34;
}
.header-pill.paused {
  background: rgba(255, 149, 0, 0.16);
  color: #d97706;
}
.pill-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #28c840;
}
.header-open-btn {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: GrayText;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease;
}
.header-open-btn:hover {
  background: rgba(128, 128, 128, 0.14);
  color: CanvasText;
}
.search-bar {
  position: relative;
  display: flex;
  align-items: center;
}
.search-ico {
  position: absolute;
  left: 10px;
  color: GrayText;
  opacity: 0.72;
  pointer-events: none;
}
.search-clear-btn {
  position: absolute;
  right: 7px;
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 50%;
  background: rgba(128, 128, 128, 0.18);
  color: inherit;
  font-size: 10px;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
}
.bookmark-sync-status { display: flex; flex-wrap: wrap; gap: 4px 10px; color: GrayText; font-size: 11px; }
.bookmark-sync-status span { display: inline-flex; align-items: center; gap: 4px; }
.site-favicon { position: relative; display: inline-grid; place-items: center; flex: none; width: 24px; height: 24px; border-radius: 6px; background: var(--gg-plate); border: 0.5px solid var(--gg-border); color: #3a3a3c; font-weight: 600; font-size: 11px; }
.site-favicon img { position: absolute; width: 18px; height: 18px; border-radius: 4px; object-fit: contain; }
.search-input, .field {
  width: 100%;
  box-sizing: border-box;
  border: 0.5px solid var(--gg-border);
  border-radius: 10px;
  padding: 7px 28px 7px 30px;
  font-size: 12.5px;
  background: var(--gg-card);
  color: inherit;
  outline: none;
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}
.field { padding: 6px 9px; border-radius: 8px; }
.search-input:focus, .field:focus {
  border-color: var(--gg-accent);
  background: var(--gg-surface);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--gg-accent) 26%, transparent);
}
.section, .save-section {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.sec-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11.5px;
  font-weight: 600;
  color: GrayText;
}
.sec-sub-hint {
  font-size: 10.5px;
  font-weight: 400;
  opacity: 0.72;
}
.top-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px 6px;
}
.top-tile {
  border: none;
  padding: 2px 2px 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  overflow: visible;
}
.tile-plate {
  position: relative;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--gg-plate);
  border: 0.5px solid var(--gg-border);
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  display: inline-grid;
  place-items: center;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}
.tile-plate.incognito {
  border-color: var(--gg-incog-border);
}
.top-tile:hover .tile-plate {
  transform: translateY(-2px);
  box-shadow: 0 5px 12px rgba(0, 0, 0, 0.14);
}
.tile-mono {
  font-size: 15px;
  font-weight: 700;
  color: #3a3a3c;
}
.tile-plate img {
  position: absolute;
  width: 24px;
  height: 24px;
  border-radius: 5px;
  object-fit: contain;
}
.tile-badge-incog, .tile-badge-paused {
  position: absolute;
  top: -4px;
  left: -4px;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: var(--gg-incog);
  color: #fff;
  display: inline-grid;
  place-items: center;
  box-shadow: 0 0 0 2px var(--gg-surface);
  z-index: 2;
}
.tile-badge-paused {
  width: 15px;
  height: 15px;
  background: #8e8e93;
}
.tile-open-dot {
  position: absolute;
  top: -3px;
  left: -3px;
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #28c840;
  box-shadow: 0 0 0 2px var(--gg-surface);
  z-index: 2;
}
.tile-title {
  font-size: 11px;
  width: 100%;
  max-width: 78px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  text-align: center;
  opacity: 0.9;
}
.card {
  padding: 11px 12px;
  border-radius: 12px;
  background: var(--gg-card);
  border: 0.5px solid var(--gg-border);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.page-hero {
  display: flex;
  align-items: center;
  gap: 10px;
}
.page-favicon {
  position: relative;
  flex: none;
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--gg-plate);
  border: 0.5px solid var(--gg-border);
  display: inline-grid;
  place-items: center;
}
.page-mono {
  font-size: 13px;
  font-weight: 700;
  color: #3a3a3c;
}
.page-favicon img {
  position: absolute;
  width: 22px;
  height: 22px;
  border-radius: 4px;
  object-fit: contain;
}
.page-meta {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.page-title-input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 6px;
  padding: 2px 5px;
  margin: -2px -5px;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 13px;
  font-weight: 600;
  outline: none;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.page-title-input:hover {
  background: rgba(128, 128, 128, 0.1);
}
.page-title-input:focus {
  background: var(--gg-surface);
  border-color: var(--gg-accent);
  box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--gg-accent) 24%, transparent);
}
.page-domain {
  font-size: 11px;
  color: GrayText;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.suggest-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  max-width: 100%;
  min-width: 0;
  border: 0.5px solid var(--gg-border);
  border-radius: 99px;
  padding: 3px 9px;
  font-size: 11.5px;
  background: var(--gg-surface);
  color: inherit;
  cursor: pointer;
  transition: background 0.14s ease, color 0.14s ease, border-color 0.14s ease;
}
.chip > span:last-child {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.chip:hover {
  border-color: color-mix(in srgb, var(--gg-accent) 50%, transparent);
}
.chip.active {
  background: var(--gg-accent);
  border-color: var(--gg-accent);
  color: #fff;
}
.chip-spark {
  font-size: 10px;
}
.suggest-reason {
  margin: -2px 2px 0;
  font-size: 11px;
  color: GrayText;
  line-height: 1.4;
}
.prefs-disclosure {
  border-top: 0.5px solid var(--gg-border);
  padding-top: 7px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.prefs-toggle-row {
  width: 100%;
  border: none;
  background: transparent;
  color: inherit;
  padding: 2px 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 11.5px;
  cursor: pointer;
}
.prefs-toggle-label {
  color: GrayText;
  font-weight: 500;
}
.prefs-summary {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.prefs-summary-text {
  font-size: 11.5px;
  opacity: 0.85;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 150px;
}
.prefs-chev {
  color: GrayText;
  flex: none;
  transition: transform 0.16s ease;
}
.prefs-chev.open {
  transform: rotate(180deg);
}
.prefs-body {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.prefs-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.prefs-item-label {
  font-size: 11.5px;
  color: GrayText;
  flex: none;
}
.prefs-select {
  flex: 1;
  min-width: 0;
  max-width: 196px;
  height: 26px;
  padding: 0 7px;
  border-radius: 7px;
  border: 0.5px solid var(--gg-border);
  background: var(--gg-surface);
  color: inherit;
  font-size: 11.5px;
  outline: none;
}
.prefs-select:focus {
  border-color: var(--gg-accent);
}
.prefs-locked-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 8px;
  border-radius: 7px;
  border: 0.5px solid var(--gg-border);
  background: var(--gg-surface);
  color: inherit;
  font-size: 11.5px;
  cursor: pointer;
  max-width: 205px;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.prefs-locked-btn:hover {
  background: color-mix(in srgb, var(--gg-accent) 10%, var(--gg-surface));
  border-color: color-mix(in srgb, var(--gg-accent) 42%, transparent);
}
.prefs-locked-val {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.78;
}
.pro-pill {
  flex: none;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.3px;
  padding: 1px 5px;
  border-radius: 99px;
  background: color-mix(in srgb, var(--gg-accent) 16%, transparent);
  color: var(--gg-accent-text);
}
.prefs-incog-row {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 9px;
  border-radius: 8px;
  border: 0.5px solid var(--gg-border);
  background: var(--gg-surface);
  cursor: pointer;
  user-select: none;
  transition: background 0.14s ease, border-color 0.14s ease;
}
.prefs-incog-row.on {
  background: var(--gg-incog-bg);
  border-color: var(--gg-incog-border);
}
.prefs-incog-row.locked:hover {
  background: color-mix(in srgb, var(--gg-accent) 9%, var(--gg-surface));
  border-color: color-mix(in srgb, var(--gg-accent) 40%, transparent);
}
.prefs-incog-ico {
  flex: none;
  color: GrayText;
}
.prefs-incog-row.on .prefs-incog-ico {
  color: var(--gg-incog-text);
}
.prefs-incog-title {
  flex: 1;
  min-width: 0;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.prefs-inherit-tag {
  font-size: 10.5px;
  font-weight: 400;
  color: var(--gg-incog-text);
  margin-left: 3px;
}
.mini-switch {
  flex: none;
  width: 28px;
  height: 16px;
  border-radius: 99px;
  background: rgba(128, 128, 128, 0.32);
  padding: 2px;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  transition: background 0.16s ease;
}
.mini-switch.on {
  background: var(--gg-incog);
}
.mini-thumb {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.25);
  transition: transform 0.16s ease;
}
.mini-switch.on .mini-thumb {
  transform: translateX(12px);
}
.prefs-warn {
  margin: 0;
  font-size: 10.5px;
  line-height: 1.4;
  color: #d97706;
}
.save-cta {
  border-radius: 16px !important;
  height: 32px;
  font-weight: 600 !important;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ghost-btn {
  flex: 0 0 auto !important;
}
.result-group {
  display: flex;
  flex-direction: column;
}
.row-switch-btn {
  flex: none;
  width: 22px;
  height: 22px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: GrayText;
  display: inline-grid;
  place-items: center;
  cursor: pointer;
  transition: background 0.12s ease, transform 0.14s ease, color 0.12s ease;
}
.row-switch-btn:hover, .row-switch-btn.open {
  background: rgba(128, 128, 128, 0.16);
  color: CanvasText;
}
.row-switch-btn.open svg {
  transform: rotate(180deg);
}
.chooser-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  padding: 4px 8px 7px 36px;
}
.chooser-sep {
  width: 1px;
  height: 14px;
  background: var(--gg-border);
  margin: 0 1px;
  flex: none;
}
.chooser-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 24px;
  padding: 0 8px;
  border-radius: 99px;
  border: 0.5px solid var(--gg-border);
  background: var(--gg-surface);
  color: inherit;
  font-size: 11px;
  cursor: pointer;
  transition: background 0.14s ease, border-color 0.14s ease, box-shadow 0.14s ease;
}
.chooser-chip:hover:not(:disabled) {
  border-color: color-mix(in srgb, var(--gg-accent) 48%, transparent);
  background: color-mix(in srgb, var(--gg-accent) 10%, var(--gg-surface));
}
.chooser-chip.incog-toggle {
  gap: 5px;
  padding: 0 6px 0 8px;
  border-color: var(--gg-border);
  background: var(--gg-surface);
  color: inherit;
  font-weight: 600;
}
.chooser-chip.incog-toggle.on {
  background: #ffffff;
  border-color: rgba(124, 58, 237, 0.34);
  color: #7c3aed;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.14);
}
.chooser-chip.incog-toggle.on:hover {
  background: #ffffff;
  border-color: rgba(124, 58, 237, 0.5);
}
.chooser-switch {
  width: 20px;
  height: 12px;
  border-radius: 99px;
  padding: 1.5px;
  box-sizing: border-box;
  background: rgba(128, 128, 128, 0.32);
  display: inline-flex;
  align-items: center;
  transition: background 0.16s ease;
}
.chooser-switch.on {
  background: #7c3aed;
}
.chooser-thumb {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #ffffff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.24);
  transition: transform 0.16s ease;
}
.chooser-switch.on .chooser-thumb {
  transform: translateX(8px);
}
.chooser-chip.incog {
  border-color: var(--gg-incog-border);
}
.chooser-chip.locked {
  opacity: 0.65;
}
.chooser-chip.disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.chooser-chip kbd {
  font-size: 9.5px;
  opacity: 0.65;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}
.chip-lock { font-size: 9.5px; }
.chip-warn { font-size: 9.5px; color: #d97706; }
.results-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
}
.popup.searching {
  /* 不能用 100dvh：Chromium 扩展弹窗会根据当前内容收缩视口，异步搜索结果返回时会被 100dvh 锁死并挤扁 .result-list */
  max-height: 580px;
}
.popup.searching > :not(.results-box), .results-box > :not(.result-list) {
  flex-shrink: 0;
}
.result-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-height: 0;
  max-height: 340px;
  overflow-y: auto;
}
.web-search-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-height: 34px;
  padding: 6px 8px;
  border: 1px solid color-mix(in srgb, var(--gg-accent) 25%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--gg-accent) 9%, transparent);
  color: inherit;
  text-align: left;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.web-search-row.active, .web-search-row:hover {
  background: var(--gg-accent);
  color: #fff;
}
.web-search-row:disabled {
  opacity: .6;
  cursor: default;
}
.web-search-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.web-search-row kbd {
  flex: none;
  padding: 0 4px;
  border: 1px solid currentColor;
  border-radius: 4px;
  font: inherit;
}
.result-row {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  border: none;
  border-radius: 7px;
  padding: 6px 8px;
  text-align: left;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.result-row.active, .result-row:hover {
  background: rgba(88, 86, 214, 0.14);
}
.res-main {
  flex: 1;
  min-width: 0;
}
.target-open-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 22px;
  padding: 0 7px;
  border: 1px solid rgba(128, 128, 128, 0.25);
  border-radius: 99px;
  background: rgba(128, 128, 128, 0.12);
  color: inherit;
  font-size: 10.5px;
  cursor: pointer;
}
.target-open-btn:hover {
  background: #5856d6;
  border-color: #5856d6;
  color: #fff;
}
.target-open-btn .arrow {
  font-size: 9.5px;
  opacity: 0.85;
}
.search-kbd-hint {
  display: flex;
  gap: 10px;
  padding: 4px 6px 0;
  font-size: 10px;
  opacity: 0.55;
}
.res-title-row {
  display: flex;
  align-items: center;
  gap: 6px;
}
.res-title {
  font-size: 12.5px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sem-badge {
  flex: none;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 99px;
  background: rgba(0, 122, 255, 0.16);
  color: #007aff;
}
.open-badge {
  flex: none;
  font-size: 10px;
  padding: 1px 5px;
  border-radius: 99px;
  background: rgba(52, 199, 89, 0.16);
  color: #248a3d;
}
.incog-badge {
  flex: none;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(124, 58, 237, 0.14);
  color: #6d28d9;
  font-weight: 500;
}
.incog-paused-badge {
  flex: none;
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(142, 142, 147, 0.16);
  color: #6e6e73;
}
.tabs-grant-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  padding: 6px 9px;
  border-radius: 7px;
  background: rgba(88, 86, 214, 0.1);
  font-size: 11px;
}
.tabs-grant-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}
.muted-link {
  color: GrayText;
  opacity: 0.75;
}
.muted-link:hover {
  opacity: 1;
  text-decoration: underline;
}
.uninstall-hint-row {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  padding: 0 2px;
  font-size: 11px;
}
.tabs-explain-card {
  border-color: rgba(88, 86, 214, 0.32);
  background: rgba(88, 86, 214, 0.06);
}
.tabs-opt-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 9px;
  background: rgba(88, 86, 214, 0.09);
  border: 1px solid rgba(88, 86, 214, 0.24);
  cursor: pointer;
  user-select: none;
  transition: background 0.15s ease, border-color 0.15s ease;
}
.tabs-opt-card:hover {
  background: rgba(88, 86, 214, 0.13);
  border-color: rgba(88, 86, 214, 0.36);
}
.tabs-opt-check {
  flex: none;
  width: 15px;
  height: 15px;
  margin: 2px 0 0;
  accent-color: #5856d6;
  cursor: pointer;
}
.tabs-opt-body {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.tabs-opt-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  font-weight: 600;
}
.rec-badge {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(88, 86, 214, 0.18);
  color: #5856d6;
}
@media (prefers-color-scheme: dark) {
  .header-pill.online {
    background: rgba(48, 209, 88, 0.18);
    color: #30d158;
  }
  .header-pill.paused {
    background: rgba(255, 159, 10, 0.2);
    color: #ff9f0a;
  }
  .open-badge {
    background: rgba(48, 209, 88, 0.2);
    color: #30d158;
  }
  .incog-badge {
    background: rgba(124, 58, 237, 0.24);
    color: #a78bfa;
  }
  .incog-paused-badge {
    background: rgba(142, 142, 147, 0.24);
    color: #aeaeb2;
  }
  .sem-badge {
    background: rgba(139, 137, 255, 0.22);
    color: #a5a3ff;
  }
  .rec-badge {
    background: rgba(139, 137, 255, 0.22);
    color: #a5a3ff;
  }
  .prefs-warn, .chip-warn {
    color: #ff9f0a;
  }
}
.tabs-opt-desc {
  font-size: 11.5px;
  line-height: 1.45;
  opacity: 0.78;
}
.grant-page {
  min-width: 348px;
  padding: 36px 20px;
  display: flex;
  justify-content: center;
}
.grant-card {
  max-width: 440px;
  width: 100%;
  padding: 20px;
  border-radius: 14px;
  background: rgba(128, 128, 128, 0.09);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.grant-title {
  font-size: 15px;
  font-weight: 600;
}
.pin-guide {
  font-size: 11.5px;
  line-height: 1.5;
  padding: 8px 10px;
  border-radius: 8px;
  background: rgba(128, 128, 128, 0.1);
}
.res-meta {
  font-size: 11px;
  opacity: 0.65;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.res-snippet {
  font-size: 10.5px;
  opacity: 0.72;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  margin-top: 1px;
}
.offline-tip {
  font-size: 11px;
  padding: 6px 8px;
  border-radius: 6px;
  background: rgba(255, 149, 0, 0.14);
}
.empty-search {
  text-align: center;
  padding: 12px 6px;
  font-size: 12px;
}
.verify-code {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: 8px;
  text-align: center;
  padding: 8px 0;
  border-radius: 8px;
  background: rgba(0, 122, 255, 0.12);
  color: #007aff;
  font-variant-numeric: tabular-nums;
}
.subtitle, .hint, .muted, .error { margin: 0; font-size: 12px; }
.hint, .muted { opacity: 0.65; font-size: 11px; }
.error { color: #ff3b30; }
.ok-tip { color: #34c759; font-weight: 500; }
.actions { display: flex; gap: 6px; }
.btn {
  flex: 1;
  border: none;
  border-radius: 7px;
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  background: rgba(128, 128, 128, 0.16);
  color: inherit;
}
.btn.primary { background: var(--gg-accent); color: #fff; }
.btn.danger { flex: 0 0 auto; background: rgba(255, 59, 48, 0.14); color: #ff3b30; }
.link-btn {
  border: none;
  background: none;
  color: var(--gg-accent-text);
  font-size: 11.5px;
  cursor: pointer;
  padding: 0;
}
.hold-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 7px 9px;
  border-radius: 7px;
  background: rgba(255, 149, 0, 0.16);
  font-size: 12px;
}
.footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 6px;
  border-top: 1px solid rgba(128, 128, 128, 0.16);
  font-size: 11px;
}
.foot-left, .foot-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.foot-left {
  flex: 1;
  min-width: 0;
}
.foot-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.foot-right {
  flex-shrink: 0;
}
.dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #8e8e93;
}
.dot.online { background: #34c759; }
.dot.pairing, .dot.connecting, .dot.syncing { background: #007aff; }
.dot.held, .dot.rejected { background: #ff9500; }
</style>
