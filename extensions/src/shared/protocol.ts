export const PROTOCOL_VERSION = 1;
export const WS_PORT_START = 47321;
export const WS_PORT_END = 47330;
export const NATIVE_HOST_NAME = 'com.gogems.bridge';
export const MAX_PENDING_QUEUE = 10_000;
export const TREE_CHUNK_SIZE = 1500;

export type RootKey = 'bar' | 'other' | 'menu';

export interface WireTreeNode {
  native_id: string;
  parent_native_id: string | null;
  root_key: RootKey;
  kind: 'folder' | 'bookmark';
  title: string;
  url: string | null;
  index: number;
  date_added: number | null;
}

export interface WireOp {
  op_id: string;
  ts: number;
  op_type: 'create' | 'update' | 'move' | 'remove' | 'reorder';
  native_id: string | null;
  gid: string | null;
  kind: 'folder' | 'bookmark' | null;
  parent_native_id: string | null;
  parent_gid: string | null;
  root_key: RootKey | null;
  index: number | null;
  title: string | null;
  url: string | null;
  in_import_batch?: boolean;
  child_native_ids?: string[];
}

export interface TopSiteWireItem {
  url: string;
  title: string;
  rank: number;
}

export interface CachedTopSite {
  id: string;
  url: string;
  title: string;
  pinned: boolean;
  pin_order: number;
  frequent_browser_kinds: string[];
  is_bookmarked: boolean;
  effective_endpoint_id: string | null;
  effective_incognito?: boolean;
  incognito_paused?: boolean;
  incognito_source_label?: string;
}

export interface PopupSearchItem {
  gid: string;
  title: string;
  url: string | null;
  domain: string;
  folder_path: string;
  effective_endpoint_id?: string | null;
  effective_browser_kind?: string | null;
  effective_browser_name?: string | null;
  effective_incognito?: boolean;
  incognito_paused?: boolean;
  incognito_source_label?: string;
  semantic_match?: boolean;
  snippet?: string;
}

export interface FolderSuggestionItem {
  gid: string;
  title: string;
  path: string;
  reason: string;
  native_id?: string | null;
}

export interface BookmarkSyncItem {
  id: string;
  kind: string;
  name: string;
  online: boolean;
  phase: 'synced' | 'pending' | 'offline' | 'failed' | 'paused';
}

export interface OpenUrlCandidateWire {
  id: string;
  url: string;
  match_mode: 'exact' | 'origin';
}

export type ClientMessage =
  | {
      type: 'pair_request';
      v: number;
      browser_kind: string;
      browser_name: string;
      browser_version: string;
      extension_role: 'main' | 'newtab';
      verify_code: string;
    }
  | {
      type: 'auth';
      v: number;
      token: string;
      extension_version: string;
      bookmarks_ready?: boolean;
      browser_version?: string;
    }
  | { type: 'op'; v: number; op: WireOp }
  | {
      type: 'ack';
      v: number;
      op_id: string;
      ok: boolean;
      new_native_id: string | null;
      error: string | null;
    }
  | {
      type: 'tree_chunk';
      v: number;
      sync_session_id: string;
      chunk_index: number;
      total_chunks: number;
      purpose: 'reconcile' | 'consistency_check' | 'daily_consistency_check' | 'initial_merge';
      nodes: WireTreeNode[];
    }
  | { type: 'tree_hash'; v: number; hash: string; node_count: number }
  | { type: 'search'; v: number; req_id: string; query: string }
  | { type: 'search_web_in_target'; v: number; req_id: string; query: string }
  | { type: 'suggest_folders'; v: number; req_id: string; url: string; title: string }
  | { type: 'bookmark_sync_status'; v: number; req_id: string; native_id: string }
  | {
      type: 'get_bookmark_prefs';
      v: number;
      req_id: string;
      native_id?: string | null;
      folder_native_id?: string | null;
      url?: string | null;
    }
  | {
      type: 'set_bookmark_prefs';
      v: number;
      req_id: string;
      native_id: string;
      url?: string | null;
      default_endpoint_id?: string | null;
      clear_default_endpoint?: boolean;
      incognito_mode?: string | null;
      set_incognito_mode?: boolean;
    }
  | { type: 'top_sites_report'; v: number; items: TopSiteWireItem[] }
  | { type: 'opened'; v: number; url: string; via: string; incognito?: boolean }
  | {
      type: 'open_in_target';
      v: number;
      req_id?: string | null;
      url: string;
      bookmark_gid?: string | null;
      target_endpoint_id?: string | null;
      user_explicit_target?: boolean;
      via: string;
      force_new_tab?: boolean;
      incognito?: boolean;
      incognito_override?: boolean | null;
      bypass_paused_guard?: boolean;
      source_tab_id?: number | null;
    }
  | {
      type: 'check_open_urls_proxy';
      v: number;
      req_id: string;
      candidates: OpenUrlCandidateWire[];
    }
  | {
      type: 'open_url_result';
      v: number;
      req_id: string;
      switched: boolean;
      tab_id: number | null;
      has_tabs_permission: boolean;
      error: string | null;
    }
  | { type: 'search_web_result'; v: number; req_id: string; ok: boolean; error: string | null }
  | {
      type: 'check_open_urls_result';
      v: number;
      req_id: string;
      matched_ids: string[];
      has_tabs_permission: boolean;
    }
  | {
      type: 'tabs_permission_status';
      v: number;
      has_tabs_permission: boolean;
    }
  | { type: 'ping'; v: number; ts: number };

export type ServerMessage =
  | {
      type: 'pair_pending';
      v: number;
      request_id: string;
      browser_kind: string;
      browser_name: string;
      browser_version: string;
    }
  | {
      type: 'pair_result';
      v: number;
      approved: boolean;
      endpoint_id: string | null;
      token: string | null;
      token_scope: string | null;
      browser_kind?: string | null;
      browser_name?: string | null;
      reason: string | null;
    }
  | {
      type: 'auth_result';
      v: number;
      paused_by_plan?: boolean;
      ok: boolean;
      error_code?: string | null;
      endpoint_id: string | null;
      browser_kind?: string | null;
      display_name: string | null;
      status: string | null;
      token_scope: string | null;
      reuse_open_tab?: boolean;
      language?: string;
      is_pro_unlocked?: boolean;
      browsers?: WireBrowserOption[];
      reason: string | null;
    }
  | { type: 'op'; v: number; op: WireOp; expected_subtree?: string }
  | {
      type: 'ack';
      v: number;
      op_id: string;
      ok: boolean;
      gid: string | null;
      error: string | null;
    }
  | {
      type: 'request_tree';
      v: number;
      sync_session_id: string;
      purpose: 'reconcile' | 'consistency_check' | 'daily_consistency_check' | 'initial_merge';
    }
  | {
      type: 'batch_hold';
      v: number;
      guard_id: string;
      kind: string;
      count: number;
      reason: string;
    }
  | {
      type: 'open_url';
      v: number;
      req_id?: string;
      url: string;
      urls?: string[];
      reuse?: boolean;
      incognito?: boolean;
      match_mode?: 'exact' | 'origin';
      close_tab_id?: number | null;
    }
  | { type: 'search_web'; v: number; req_id: string; query: string }
  | {
      type: 'check_open_urls';
      v: number;
      req_id: string;
      candidates: OpenUrlCandidateWire[];
    }
  | {
      type: 'open_extension_page';
      v: number;
      path: string;
    }
  | {
      type: 'open_in_target_result';
      v: number;
      req_id: string;
      handled: boolean;
      switched: boolean;
      incognito_guard?: boolean;
      error?: string;
    }
  | {
      type: 'check_open_urls_proxy_result';
      v: number;
      req_id: string;
      matched_ids: string[];
    }
  | { type: 'search_result'; v: number; req_id: string; items: PopupSearchItem[] }
  | { type: 'suggest_folders_result'; v: number; req_id: string; suggestions: FolderSuggestionItem[] }
  | { type: 'bookmark_sync_status_result'; v: number; req_id: string; items: BookmarkSyncItem[] }
  | {
      type: 'bookmark_prefs_result';
      v: number;
      req_id: string;
      gid: string | null;
      default_endpoint_id: string | null;
      incognito_mode: string | null;
      effective_incognito: boolean;
      folder_effective_incognito?: boolean;
      inherited_incognito: boolean;
      incognito_paused: boolean;
      folder_opener_name: string | null;
      folder_opener_kind: string | null;
    }
  | {
      type: 'set_bookmark_prefs_result';
      v: number;
      req_id: string;
      ok: boolean;
      error: string | null;
    }
  | {
      type: 'top_sites';
      v: number;
      auto_recommend: boolean;
      display_count: number;
      reuse_open_tab?: boolean;
      language?: string;
      items: CachedTopSite[];
    }
  | {
      type: 'settings_sync';
      v: number;
      language: string;
      reuse_open_tab: boolean;
      is_pro_unlocked?: boolean;
      browsers?: WireBrowserOption[];
    }
  | {
      type: 'sync_status';
      v: number;
      paused_by_plan?: boolean;
      phase: string;
      done: number;
      total: number;
      bookmark_count: number;
      folder_count: number;
      remote_bookmark_count: number | null;
      reconcile_state: string;
      diff_count: number;
      last_sync_at: number | null;
    }
  | { type: 'pong'; v: number; ts: number }
  | { type: 'error'; v: number; code: string; message: string };

export interface WireBrowserOption {
  id: string;
  browser_kind: string;
  display_name: string;
  paused_by_plan: boolean;
  supports_incognito: boolean;
}

export interface BookmarkPrefsResponse {
  gid: string | null;
  default_endpoint_id: string | null;
  incognito_mode: string | null;
  effective_incognito: boolean;
  folder_effective_incognito?: boolean;
  inherited_incognito: boolean;
  incognito_paused: boolean;
  folder_opener_name: string | null;
  folder_opener_kind: string | null;
}

export interface ExtensionSyncStatus {
  phase: string;
  done: number;
  total: number;
  bookmarkCount: number;
  folderCount: number;
  remoteBookmarkCount: number | null;
  reconcileState: string;
  diffCount: number;
  lastSyncAt: number | null;
}

export interface ExtensionUiState {
  syncBlock?: 'unverified_browser' | 'bookmarks_unavailable' | 'connection_paused';
  connectionState: 'html' | 'disconnected' | 'connecting' | 'pairing' | 'online' | 'held' | 'rejected';
  paired: boolean;
  endpointId: string | null;
  displayName: string | null;
  verifyCode: string | null;
  pendingCount: number;
  lastSyncAt: number | null;
  syncStatus?: ExtensionSyncStatus | null;
  pausedByPlan?: boolean;
  holdInfo: { kind: string; count: number; reason: string } | null;
  lastError: string | null;
  browserKind?: string;
  browserName: string;
  target: 'chrome' | 'firefox';
  topSites: CachedTopSite[];
  topSitesAutoRecommend: boolean;
  hasTopSitesPermission: boolean;
  hasTabsPermission: boolean;
  reuseOpenTab: boolean;
  language?: string;
  isProUnlocked?: boolean;
  browsers?: WireBrowserOption[];
}

export interface NewtabUiState {
  connectionState: 'disconnected' | 'connecting' | 'pairing' | 'online' | 'rejected';
  paired: boolean;
  endpointId: string | null;
  verifyCode: string | null;
  lastError: string | null;
  browserKind?: string;
  browserName: string;
  target: 'chrome' | 'firefox';
  topSites: CachedTopSite[];
  displayCount: number;
  reuseOpenTab: boolean;
  language?: string;
}
