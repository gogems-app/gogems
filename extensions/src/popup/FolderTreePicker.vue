<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { t, tf } from '../shared/i18n';

export interface FolderTreeNode {
  id: string;
  parentId: string | null;
  title: string;
  compactPath: string;
  parentPath: string;
  depth: number;
  rootKind: 'bar' | 'other' | 'menu' | null;
  hasChildren: boolean;
  bookmarkCount: number;
  ancestorIds: string[];
}

const props = withDefaults(
  defineProps<{
    modelValue: string;
    folders: FolderTreeNode[];
    allowCreate?: boolean;
  }>(),
  {
    allowCreate: true,
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', id: string): void;
  (e: 'open-change', open: boolean): void;
  (e: 'create-folder', payload: { parentId: string; title: string; done: (createdId: string | null) => void }): void;
}>();

const isOpen = ref(false);
const query = ref('');
const expandedIds = ref<Set<string>>(new Set());
const highlightedId = ref<string | null>(null);
const isCreating = ref(false);
const newFolderName = ref('');
const isSubmittingCreate = ref(false);

const searchInputRef = ref<HTMLInputElement | null>(null);
const createInputRef = ref<HTMLInputElement | null>(null);
const listContainerRef = ref<HTMLDivElement | null>(null);
const panelRef = ref<HTMLDivElement | null>(null);

const trimmedQuery = computed(() => query.value.trim());
const isSearching = computed(() => trimmedQuery.value.length > 0);

const selectedNode = computed(() =>
  props.folders.find((f) => f.id === props.modelValue) ?? null
);

const displayTriggerParts = computed(() => {
  const node = selectedNode.value;
  if (!node) {
    return { prefix: '', leaf: t('选择位置'), full: t('选择位置') };
  }
  if (!node.parentPath) {
    return { prefix: '', leaf: node.title, full: node.compactPath };
  }
  return {
    prefix: `${node.parentPath} › `,
    leaf: node.title,
    full: node.compactPath,
  };
});

const expandableIds = computed(() =>
  new Set(props.folders.filter((f) => f.hasChildren).map((f) => f.id))
);

const isAllExpanded = computed(() => {
  const exp = expandableIds.value;
  if (exp.size === 0) return false;
  for (const id of exp) {
    if (!expandedIds.value.has(id)) return false;
  }
  return true;
});

const visibleFolders = computed<FolderTreeNode[]>(() => {
  if (isSearching.value) {
    const q = trimmedQuery.value.toLowerCase();
    return props.folders.filter(
      (f) => f.title.toLowerCase().includes(q) || f.compactPath.toLowerCase().includes(q)
    );
  }
  return props.folders.filter((f) =>
    f.ancestorIds.every((ancId) => expandedIds.value.has(ancId))
  );
});

const createParentNode = computed<FolderTreeNode | null>(() => {
  if (highlightedId.value) {
    const hi = props.folders.find((f) => f.id === highlightedId.value);
    if (hi) return hi;
  }
  if (selectedNode.value) return selectedNode.value;
  return props.folders.find((f) => f.rootKind === 'bar') ?? props.folders[0] ?? null;
});

function initExpansionAndHighlight() {
  const next = new Set<string>();
  for (const f of props.folders) {
    if (f.rootKind !== null) next.add(f.id);
    if (props.folders.length <= 18 && f.hasChildren) next.add(f.id);
  }
  const sel = selectedNode.value;
  if (sel) {
    for (const ancId of sel.ancestorIds) next.add(ancId);
    highlightedId.value = sel.id;
  } else {
    highlightedId.value = props.folders[0]?.id ?? null;
  }
  expandedIds.value = next;
}

function scrollRowIntoView(id: string | null, block: ScrollLogicalPosition = 'nearest') {
  if (!id || !listContainerRef.value) return;
  const el = listContainerRef.value.querySelector(`[data-folder-id="${CSS.escape(id)}"]`);
  if (el instanceof HTMLElement) {
    el.scrollIntoView({ block });
  }
}

async function openPanel() {
  if (isOpen.value) return;
  query.value = '';
  isCreating.value = false;
  newFolderName.value = '';
  initExpansionAndHighlight();
  isOpen.value = true;
  emit('open-change', true);
  await nextTick();
  panelRef.value?.scrollIntoView({ block: 'nearest' });
  scrollRowIntoView(highlightedId.value, 'center');
  searchInputRef.value?.focus();
}

function closePanel() {
  if (!isOpen.value) return;
  isOpen.value = false;
  isCreating.value = false;
  newFolderName.value = '';
  query.value = '';
  emit('open-change', false);
}

function togglePanel() {
  if (isOpen.value) {
    closePanel();
  } else {
    void openPanel();
  }
}

function selectFolder(id: string) {
  emit('update:modelValue', id);
  closePanel();
}

function toggleExpand(id: string) {
  const next = new Set(expandedIds.value);
  if (next.has(id)) {
    next.delete(id);
  } else {
    next.add(id);
  }
  expandedIds.value = next;
}

function toggleExpandAll() {
  if (isAllExpanded.value) {
    const rootsOnly = new Set<string>();
    for (const f of props.folders) {
      if (f.rootKind !== null) rootsOnly.add(f.id);
    }
    expandedIds.value = rootsOnly;
  } else {
    expandedIds.value = new Set(expandableIds.value);
  }
}

async function beginCreate(prefill = '') {
  newFolderName.value = prefill;
  isCreating.value = true;
  await nextTick();
  createInputRef.value?.focus();
}

function cancelCreate() {
  isCreating.value = false;
  newFolderName.value = '';
  void nextTick(() => searchInputRef.value?.focus());
}

function submitCreate() {
  const title = newFolderName.value.trim();
  const parent = createParentNode.value;
  if (!title || !parent || isSubmittingCreate.value) return;
  isSubmittingCreate.value = true;
  emit('create-folder', {
    parentId: parent.id,
    title,
    done: (createdId) => {
      isSubmittingCreate.value = false;
      isCreating.value = false;
      newFolderName.value = '';
      if (createdId) {
        emit('update:modelValue', createdId);
        closePanel();
      }
    },
  });
}

function highlightSegments(text: string, q: string): Array<{ text: string; hit: boolean }> {
  if (!q) return [{ text, hit: false }];
  const lower = text.toLowerCase();
  const lq = q.toLowerCase();
  const out: Array<{ text: string; hit: boolean }> = [];
  let cursor = 0;
  while (cursor < text.length) {
    const idx = lower.indexOf(lq, cursor);
    if (idx === -1) {
      out.push({ text: text.slice(cursor), hit: false });
      break;
    }
    if (idx > cursor) {
      out.push({ text: text.slice(cursor, idx), hit: false });
    }
    out.push({ text: text.slice(idx, idx + q.length), hit: true });
    cursor = idx + q.length;
  }
  return out.length > 0 ? out : [{ text, hit: false }];
}

function onPanelKeydown(e: KeyboardEvent) {
  if (e.isComposing) return;

  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    if (isCreating.value) {
      cancelCreate();
    } else if (query.value) {
      query.value = '';
    } else {
      closePanel();
    }
    return;
  }

  if (isCreating.value) {
    if (e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      submitCreate();
    }
    return;
  }

  const list = visibleFolders.value;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    e.stopPropagation();
    if (list.length === 0) return;
    const idx = list.findIndex((f) => f.id === highlightedId.value);
    const next = list[Math.min(list.length - 1, idx < 0 ? 0 : idx + 1)];
    if (next) {
      highlightedId.value = next.id;
      void nextTick(() => scrollRowIntoView(next.id, 'nearest'));
    }
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    e.stopPropagation();
    if (list.length === 0) return;
    const idx = list.findIndex((f) => f.id === highlightedId.value);
    const prev = list[Math.max(0, idx <= 0 ? 0 : idx - 1)];
    if (prev) {
      highlightedId.value = prev.id;
      void nextTick(() => scrollRowIntoView(prev.id, 'nearest'));
    }
  } else if (e.key === 'ArrowRight' && !isSearching.value && !query.value) {
    const cur = list.find((f) => f.id === highlightedId.value);
    if (cur && cur.hasChildren && !expandedIds.value.has(cur.id)) {
      e.preventDefault();
      e.stopPropagation();
      toggleExpand(cur.id);
    }
  } else if (e.key === 'ArrowLeft' && !isSearching.value && !query.value) {
    const cur = list.find((f) => f.id === highlightedId.value);
    if (cur) {
      e.preventDefault();
      e.stopPropagation();
      if (cur.hasChildren && expandedIds.value.has(cur.id)) {
        toggleExpand(cur.id);
      } else if (cur.parentId) {
        highlightedId.value = cur.parentId;
        void nextTick(() => scrollRowIntoView(cur.parentId, 'nearest'));
      }
    }
  } else if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    const target = highlightedId.value ?? list[0]?.id;
    if (target) selectFolder(target);
  }
}

watch(query, () => {
  const list = visibleFolders.value;
  if (!list.some((f) => f.id === highlightedId.value)) {
    highlightedId.value = list[0]?.id ?? null;
  }
});

defineExpose({ closePanel });
</script>

<template>
  <div class="fp-root">
    <!-- 触发按钮（对齐桌面端 FolderPickerTriggerLabel：左侧图标 + 保留末级名称 + 右侧上下箭头） -->
    <button
      type="button"
      class="fp-trigger"
      :class="{ active: isOpen }"
      :title="displayTriggerParts.full"
      @click="togglePanel"
    >
      <span class="fp-trigger-icon" :class="{ accent: isOpen }">
        <!-- 书签栏 / 书签菜单 / 普通文件夹图标 -->
        <svg v-if="selectedNode?.rootKind === 'bar'" viewBox="0 0 16 16" fill="none">
          <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2.2" stroke="currentColor" stroke-width="1.35" />
          <path d="M2 6h12" stroke="currentColor" stroke-width="1.25" />
        </svg>
        <svg v-else-if="selectedNode?.rootKind === 'menu'" viewBox="0 0 16 16" fill="none">
          <path d="M3 4.2h10M3 8h10M3 11.8h7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
        </svg>
        <svg v-else viewBox="0 0 16 16" fill="none">
          <path
            d="M1.8 4.4A1.6 1.6 0 0 1 3.4 2.8h2.9l1.3 1.5h5A1.6 1.6 0 0 1 14.2 5.9v5.7a1.6 1.6 0 0 1-1.6 1.6H3.4a1.6 1.6 0 0 1-1.6-1.6V4.4Z"
            stroke="currentColor"
            stroke-width="1.35"
            stroke-linejoin="round"
          />
        </svg>
      </span>
      <span class="fp-trigger-path">
        <span v-if="displayTriggerParts.prefix" class="fp-trigger-prefix">{{ displayTriggerParts.prefix }}</span>
        <span class="fp-trigger-leaf">{{ displayTriggerParts.leaf }}</span>
      </span>
      <svg class="fp-chevron-ud" viewBox="0 0 12 14" fill="none">
        <path d="M3.2 5.1 6 2.3l2.8 2.8M3.2 8.9 6 11.7l2.8-2.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    </button>

    <!-- 展开的树形目录面板（嵌入式展开，绝不被扩展弹窗裁切） -->
    <div v-if="isOpen" ref="panelRef" class="fp-panel" @keydown="onPanelKeydown">
      <!-- 顶部即时搜索栏 + 全展/全收切换 -->
      <div class="fp-header">
        <div class="fp-search-wrap">
          <svg class="fp-search-icon" viewBox="0 0 16 16" fill="none">
            <circle cx="7.1" cy="7.1" r="4.6" stroke="currentColor" stroke-width="1.4" />
            <path d="m10.7 10.7 3 3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
          </svg>
          <input
            ref="searchInputRef"
            v-model="query"
            class="fp-search-input"
            type="text"
            :placeholder="t('搜索文件夹…')"
          />
          <button
            v-if="query"
            type="button"
            class="fp-clear-btn"
            :aria-label="t('清空')"
            @click="query = ''"
          >
            ×
          </button>
        </div>

        <button
          v-if="!isSearching && expandableIds.size > 0"
          type="button"
          class="fp-expand-all-btn"
          :title="isAllExpanded ? t('收起子文件夹') : t('展开全部文件夹')"
          @click="toggleExpandAll"
        >
          <svg v-if="isAllExpanded" viewBox="0 0 16 16" fill="none">
            <path d="M4.5 5.5 8 2.5l3.5 3M4.5 10.5 8 13.5l3.5-3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
          <svg v-else viewBox="0 0 16 16" fill="none">
            <path d="M4.5 3.5 8 6.5l3.5-3M4.5 12.5 8 9.5l3.5 3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>

      <!-- 树形目录 / 搜索结果列表 -->
      <div ref="listContainerRef" class="fp-list">
        <div v-if="visibleFolders.length === 0" class="fp-empty">
          <div class="fp-empty-text">{{ t('未找到匹配的文件夹') }}</div>
          <button
            v-if="allowCreate && trimmedQuery"
            type="button"
            class="fp-empty-create"
            @click="beginCreate(trimmedQuery)"
          >
            {{ tf('新建「{0}」', trimmedQuery) }}
          </button>
        </div>

        <!-- 搜索态：扁平双行卡片（标题高亮 + 父级面包屑路径） -->
        <template v-else-if="isSearching">
          <button
            v-for="node in visibleFolders"
            :key="node.id"
            :data-folder-id="node.id"
            type="button"
            class="fp-search-row"
            :class="{
              selected: node.id === modelValue,
              highlighted: node.id === highlightedId,
            }"
            :title="node.compactPath"
            @mouseenter="highlightedId = node.id"
            @click="selectFolder(node.id)"
          >
            <span class="fp-node-icon" :class="{ accent: node.id === modelValue || node.rootKind !== null }">
              <svg viewBox="0 0 16 16" fill="none">
                <path
                  d="M1.8 4.4A1.6 1.6 0 0 1 3.4 2.8h2.9l1.3 1.5h5A1.6 1.6 0 0 1 14.2 5.9v5.7a1.6 1.6 0 0 1-1.6 1.6H3.4a1.6 1.6 0 0 1-1.6-1.6V4.4Z"
                  :fill="node.id === modelValue ? 'currentColor' : 'none'"
                  stroke="currentColor"
                  stroke-width="1.3"
                  stroke-linejoin="round"
                />
              </svg>
            </span>
            <span class="fp-search-body">
              <span class="fp-search-title">
                <template v-for="(seg, sIdx) in highlightSegments(node.title, trimmedQuery)" :key="sIdx">
                  <strong v-if="seg.hit" class="fp-hit">{{ seg.text }}</strong>
                  <span v-else>{{ seg.text }}</span>
                </template>
              </span>
              <span v-if="node.parentPath" class="fp-search-path">{{ node.parentPath }}</span>
            </span>
            <span v-if="node.bookmarkCount > 0" class="fp-count">{{ node.bookmarkCount }}</span>
            <svg v-if="node.id === modelValue" class="fp-check" viewBox="0 0 14 14" fill="none">
              <path d="M2.6 7.3 5.5 10.2 11.4 3.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
          </button>
        </template>

        <!-- 默认态：带竖向引导线与折叠箭头的树形结构 -->
        <template v-else>
          <div
            v-for="node in visibleFolders"
            :key="node.id"
            :data-folder-id="node.id"
            class="fp-tree-row"
            :class="{
              selected: node.id === modelValue,
              highlighted: node.id === highlightedId,
              root: node.rootKind !== null,
            }"
            :title="node.compactPath"
            @mouseenter="highlightedId = node.id"
          >
            <!-- 左侧层级缩进槽与竖向引导线 -->
            <span
              v-for="level in node.depth"
              :key="level"
              class="fp-guide-slot"
              :class="{ deepest: level === node.depth }"
            ></span>

            <!-- 折叠 / 展开小箭头（点击仅展开折叠，不关闭选择面板） -->
            <button
              v-if="node.hasChildren"
              type="button"
              class="fp-caret-btn"
              :class="{ expanded: expandedIds.has(node.id) }"
              @click.stop="toggleExpand(node.id)"
            >
              <svg viewBox="0 0 10 10" fill="none">
                <path d="M3.2 2.1 6.8 5 3.2 7.9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
            <span v-else class="fp-caret-spacer"></span>

            <!-- 目录主体按钮（点击直接选中） -->
            <button type="button" class="fp-tree-main" @click="selectFolder(node.id)">
              <span class="fp-node-icon" :class="{ accent: node.id === modelValue || node.rootKind !== null }">
                <svg v-if="node.rootKind === 'bar'" viewBox="0 0 16 16" fill="none">
                  <rect x="1.8" y="2.8" width="12.4" height="10.4" rx="2.2" stroke="currentColor" stroke-width="1.35" />
                  <path d="M2 6h12" stroke="currentColor" stroke-width="1.25" />
                </svg>
                <svg v-else-if="node.rootKind === 'menu'" viewBox="0 0 16 16" fill="none">
                  <path d="M3 4.2h10M3 8h10M3 11.8h7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />
                </svg>
                <svg v-else viewBox="0 0 16 16" fill="none">
                  <path
                    d="M1.8 4.4A1.6 1.6 0 0 1 3.4 2.8h2.9l1.3 1.5h5A1.6 1.6 0 0 1 14.2 5.9v5.7a1.6 1.6 0 0 1-1.6 1.6H3.4a1.6 1.6 0 0 1-1.6-1.6V4.4Z"
                    :fill="node.id === modelValue ? 'currentColor' : 'none'"
                    stroke="currentColor"
                    stroke-width="1.3"
                    stroke-linejoin="round"
                  />
                </svg>
              </span>
              <span class="fp-node-title">{{ node.title }}</span>
              <span v-if="node.bookmarkCount > 0" class="fp-count">{{ node.bookmarkCount }}</span>
              <svg v-if="node.id === modelValue" class="fp-check" viewBox="0 0 14 14" fill="none">
                <path d="M2.6 7.3 5.5 10.2 11.4 3.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
            </button>
          </div>
        </template>
      </div>

      <!-- 底部「＋ 新建文件夹…」原地创建区 -->
      <div v-if="allowCreate" class="fp-footer">
        <div v-if="isCreating" class="fp-create-box">
          <div class="fp-create-parent">
            {{ tf('新建到「{0}」下', createParentNode?.title || t('书签栏')) }}
          </div>
          <div class="fp-create-row">
            <input
              ref="createInputRef"
              v-model="newFolderName"
              class="fp-create-input"
              type="text"
              :placeholder="t('文件夹名称')"
            />
            <button type="button" class="fp-mini-btn" @click="cancelCreate">{{ t('取消') }}</button>
            <button
              type="button"
              class="fp-mini-btn primary"
              :disabled="!newFolderName.trim() || isSubmittingCreate"
              @click="submitCreate"
            >
              {{ t('创建') }}
            </button>
          </div>
        </div>
        <button
          v-else
          type="button"
          class="fp-create-trigger"
          @click="beginCreate(isSearching && visibleFolders.length === 0 ? trimmedQuery : '')"
        >
          <span class="fp-plus">＋</span>
          <span>{{ t('新建文件夹…') }}</span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.fp-root {
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
}

.fp-trigger {
  width: 100%;
  height: 30px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 9px;
  border: 1px solid rgba(128, 128, 128, 0.25);
  border-radius: 7px;
  background: rgba(128, 128, 128, 0.08);
  color: inherit;
  font-size: 12.5px;
  cursor: pointer;
  text-align: left;
  transition: border-color 0.14s ease, background 0.14s ease;
}
.fp-trigger:hover {
  background: rgba(128, 128, 128, 0.12);
}
.fp-trigger.active {
  border-color: var(--gg-accent, #5856d6);
  background: Canvas;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--gg-accent, #5856d6) 30%, transparent);
}

.fp-trigger-icon {
  flex: none;
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.72;
}
.fp-trigger-icon.accent {
  opacity: 1;
  color: var(--gg-accent, #5856d6);
}
.fp-trigger-icon svg {
  width: 14px;
  height: 14px;
}

.fp-trigger-path {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  overflow: hidden;
  white-space: nowrap;
}
.fp-trigger-prefix {
  flex: 0 1 auto;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  opacity: 0.65;
}
.fp-trigger-leaf {
  flex: 0 0 auto;
  max-width: 72%;
  overflow: hidden;
  text-overflow: ellipsis;
  font-weight: 500;
}

.fp-chevron-ud {
  flex: none;
  width: 10px;
  height: 12px;
  opacity: 0.58;
}

.fp-panel {
  border: 1px solid rgba(128, 128, 128, 0.24);
  border-radius: 9px;
  background: Canvas;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14);
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.fp-header {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 7px;
  border-bottom: 1px solid rgba(128, 128, 128, 0.16);
}
.fp-search-wrap {
  flex: 1;
  min-width: 0;
  height: 26px;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 0 7px;
  border: 1px solid rgba(128, 128, 128, 0.24);
  border-radius: 6.5px;
  background: rgba(128, 128, 128, 0.08);
  transition: border-color 0.16s ease, box-shadow 0.16s ease, background 0.16s ease;
}
.fp-search-wrap:focus-within {
  border-color: var(--gg-accent, #5856d6);
  background: Canvas;
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--gg-accent, #5856d6) 30%, transparent);
}
.fp-search-icon {
  flex: none;
  width: 12px;
  height: 12px;
  opacity: 0.58;
}
.fp-search-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 12px;
  outline: none;
}
.fp-clear-btn {
  flex: none;
  width: 16px;
  height: 16px;
  border: none;
  border-radius: 50%;
  background: rgba(128, 128, 128, 0.24);
  color: inherit;
  font-size: 11px;
  line-height: 1;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

.fp-expand-all-btn {
  flex: none;
  width: 26px;
  height: 26px;
  border: 1px solid rgba(128, 128, 128, 0.24);
  border-radius: 6.5px;
  background: rgba(128, 128, 128, 0.08);
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.78;
}
.fp-expand-all-btn:hover {
  opacity: 1;
  background: rgba(128, 128, 128, 0.15);
}
.fp-expand-all-btn svg {
  width: 13px;
  height: 13px;
}

.fp-list {
  max-height: 236px;
  overflow-y: auto;
  padding: 4px 5px;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.fp-tree-row {
  display: flex;
  align-items: center;
  height: 28px;
  border-radius: 6.5px;
  padding-left: 2px;
  border: 0.5px solid transparent;
  box-sizing: border-box;
  transition: background 0.1s ease, border-color 0.1s ease;
}
.fp-tree-row.selected {
  background: color-mix(in srgb, var(--gg-accent, #5856d6) 10%, transparent);
}
.fp-tree-row.highlighted {
  background: color-mix(in srgb, var(--gg-accent, #5856d6) 16%, transparent);
  border-color: color-mix(in srgb, var(--gg-accent, #5856d6) 30%, transparent);
}

.fp-guide-slot {
  flex: none;
  width: 14px;
  height: 28px;
  position: relative;
}
.fp-guide-slot::before {
  content: '';
  position: absolute;
  left: 6px;
  top: 0;
  bottom: 0;
  width: 1px;
  background: rgba(128, 128, 128, 0.16);
}
.fp-guide-slot.deepest::before {
  background: rgba(128, 128, 128, 0.24);
}

.fp-caret-btn,
.fp-caret-spacer {
  flex: none;
  width: 16px;
  height: 24px;
}
.fp-caret-btn {
  border: none;
  background: transparent;
  color: inherit;
  opacity: 0.62;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  transition: transform 0.15s ease, opacity 0.15s ease;
}
.fp-caret-btn:hover {
  opacity: 1;
}
.fp-caret-btn.expanded {
  transform: rotate(90deg);
}
.fp-caret-btn svg {
  width: 9px;
  height: 9px;
}

.fp-tree-main {
  flex: 1;
  min-width: 0;
  height: 28px;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 7px 0 1px;
  text-align: left;
  font-size: 12px;
}

.fp-node-icon {
  flex: none;
  width: 14px;
  height: 14px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  opacity: 0.68;
}
.fp-node-icon.accent {
  opacity: 1;
  color: var(--gg-accent, #5856d6);
}
.fp-node-icon svg {
  width: 13.5px;
  height: 13.5px;
}

.fp-node-title {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fp-tree-row.root .fp-node-title {
  font-weight: 500;
}
.fp-tree-row.selected .fp-node-title {
  font-weight: 600;
  color: var(--gg-accent-text, var(--gg-accent, #5856d6));
}

.fp-count {
  flex: none;
  font-size: 10.5px;
  opacity: 0.48;
  font-variant-numeric: tabular-nums;
}
.fp-check {
  flex: none;
  width: 12px;
  height: 12px;
  color: var(--gg-accent, #5856d6);
}

.fp-search-row {
  width: 100%;
  box-sizing: border-box;
  border: 0.5px solid transparent;
  border-radius: 6.5px;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 5px 8px;
  text-align: left;
}
.fp-search-row.selected {
  background: color-mix(in srgb, var(--gg-accent, #5856d6) 10%, transparent);
}
.fp-search-row.highlighted {
  background: color-mix(in srgb, var(--gg-accent, #5856d6) 16%, transparent);
  border-color: color-mix(in srgb, var(--gg-accent, #5856d6) 30%, transparent);
}
.fp-search-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.fp-search-title {
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fp-hit {
  color: var(--gg-accent-text, var(--gg-accent, #5856d6));
  font-weight: 700;
}
.fp-search-path {
  font-size: 10.5px;
  opacity: 0.58;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fp-empty {
  padding: 16px 8px;
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
}
.fp-empty-text {
  font-size: 11.5px;
  opacity: 0.62;
}
.fp-empty-create {
  border: none;
  background: transparent;
  color: var(--gg-accent-text, var(--gg-accent, #5856d6));
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
}
.fp-empty-create:hover {
  text-decoration: underline;
}

.fp-footer {
  border-top: 1px solid rgba(128, 128, 128, 0.16);
}
.fp-create-trigger {
  width: 100%;
  height: 31px;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  font-size: 12px;
  font-weight: 500;
}
.fp-create-trigger:hover {
  background: rgba(128, 128, 128, 0.08);
}
.fp-plus {
  color: var(--gg-accent, #5856d6);
  font-weight: 700;
  font-size: 13px;
}

.fp-create-box {
  padding: 7px 8px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: rgba(128, 128, 128, 0.06);
}
.fp-create-parent {
  font-size: 10.5px;
  opacity: 0.68;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.fp-create-row {
  display: flex;
  align-items: center;
  gap: 5px;
}
.fp-create-input {
  flex: 1;
  min-width: 0;
  height: 24px;
  box-sizing: border-box;
  padding: 0 7px;
  border: 1px solid var(--gg-accent, #5856d6);
  border-radius: 6px;
  background: Canvas;
  color: inherit;
  font-size: 11.5px;
  outline: none;
  box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--gg-accent, #5856d6) 28%, transparent);
}
.fp-mini-btn {
  flex: none;
  height: 24px;
  padding: 0 8px;
  border: none;
  border-radius: 6px;
  background: rgba(128, 128, 128, 0.16);
  color: inherit;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
}
.fp-mini-btn.primary {
  background: var(--gg-accent, #5856d6);
  color: #fff;
}
.fp-mini-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
