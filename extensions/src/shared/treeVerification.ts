import type { WireTreeNode } from './protocol';

async function digest(rows: unknown[]): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(rows));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

function compareKey(a: readonly [string, ...unknown[]], b: readonly [string, ...unknown[]]): number {
  return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
}

// Match compute_library_tree_hash. Native IDs and SQLite gids differ between profiles.
export function treeDigest(nodes: WireTreeNode[]): Promise<string> {
  const index = new Map(nodes.map(n => [n.native_id, n]));
  const rows = nodes.map(node => {
    const path = [node.index];
    for (let p = node.parent_native_id; p !== null;) {
      const parent = index.get(p);
      if (!parent || path.length > nodes.length) throw new Error('Invalid bookmark tree');
      path.push(parent.index);
      p = parent.parent_native_id;
    }
    return [node.root_key + '/' + path.reverse().join('.'), node.kind, node.title, node.url] as const;
  });
  return digest(rows.sort(compareKey));
}

// Match native_removal_payload. A moved node or a new child invalidates the entire deletion.
export async function subtreeDigest(nodes: WireTreeNode[], id: string): Promise<string | null> {
  const children = new Map<string, WireTreeNode[]>();
  const root = nodes.find(n => n.native_id === id);
  if (!root) return null;
  for (const n of nodes) {
    if (n.parent_native_id === null) continue;
    const group = children.get(n.parent_native_id) ?? [];
    group.push(n);
    children.set(n.parent_native_id, group);
  }
  const stack = [root];
  const rows = [];
  while (stack.length) {
    const n = stack.pop()!;
    rows.push([n.native_id, n.parent_native_id, n.root_key, n.kind, n.title, n.url, n.date_added ?? null] as const);
    for (const child of children.get(n.native_id) ?? []) stack.push(child);
    children.delete(n.native_id);
  }
  return digest(rows.sort(compareKey));
}

type TreeEntry = { id: string; children?: TreeEntry[] };

// Only a confirmed absence in the raw tree is an idempotent success.
export async function removeChecked(
  id: string,
  expected: string | undefined,
  read: () => Promise<WireTreeNode[]>,
  rawTree: () => Promise<TreeEntry[]>,
  remove: () => Promise<void>,
): Promise<void> {
  async function absent(): Promise<boolean> {
    const stack = [...await rawTree()];
    if (stack.length === 0) throw new Error('Browser did not return the bookmark roots');
    while (stack.length) {
      const n = stack.pop()!;
      if (n.id === id) return false;
      for (const child of n.children ?? []) stack.push(child);
    }
    return true;
  }
  if (expected !== undefined) {
    const actual = await subtreeDigest(await read(), id);
    if (actual === null && await absent()) return;
    if (actual !== expected) throw new Error('PREVIEW_STALE');
  }
  try {
    await remove();
  } catch (error) {
    if (!(await absent())) throw error;
  }
}
