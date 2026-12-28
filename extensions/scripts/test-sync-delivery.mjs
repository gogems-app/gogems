// Run the actual background handler with a local transport and synthetic browser APIs.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import { build } from 'esbuild';

for (const browser of ['chrome', 'firefox']) {
  const { outputFiles } = await build({
    stdin: {
      contents: fs.readFileSync('src/background/index.ts', 'utf8') + `
        Object.assign(globalThis, {
          idle: async () => { await localEventQueue; await pendingWrites; },
          reportTopSitesIfPermitted,
          handleServerMessage, detectBrowserIdentity, bookmarksReady, exportWireTree, block: () => uiState.syncBlock,
          setConnected: () => { authenticated = true; },
        });`,
      resolveDir: process.cwd() + '/src/background', loader: 'ts',
    },
    bundle: true, write: false, format: 'iife',
    define: { __GOGEMS_TARGET__: JSON.stringify(browser) },
    plugins: [{
      name: 'isolated-transport',
      setup(ctx) {
        ctx.onResolve({ filter: /\/shared\/transport$/ }, () => ({ path: 'transport', namespace: 'fixture' }));
        ctx.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          contents: `export class DesktopTransport {
            constructor(callbacks) { globalThis.receive = callbacks.onMessage; }
            async connect() {}
            disconnect() { globalThis.disconnected = true; }
            isConnected() { return true; }
            send(msg) { globalThis.sent(msg); return true; }
          }`,
        }));
      },
    }],
  });
  const event = { addListener() {} };
  const updates = [];
  const listeners = {};
  const listen = key => ({ addListener(fn) { listeners[key] = fn; } });
  const storage = { gogems_top_sites_auto: false };
  let reads = 0;
  const bar = browser === 'chrome' ? '1' : 'toolbar_____';
  const mobile = 'mobile______';
  const delay = () => new Promise(resolve => setTimeout(resolve, 2));
  const api = {
    alarms: { onAlarm: listen("alarm"), create() {} },
    storage: { local: {
      async remove(key) { delete storage[key]; },
      async get() { await delay(); return structuredClone(storage); },
      async set(values) { await delay(); Object.assign(storage, structuredClone(values)); },
    } },
    permissions: { async contains() { return true; } },
    topSites: { async get() { reads++; return []; } },
    runtime: { onMessage: listen("message"), async sendMessage() {} },
    bookmarks: {
      onCreated: listen('create'), onChanged: listen('update'), onMoved: event, onRemoved: listen('remove'),
      onImportBegan: listen('begin'), onImportEnded: listen('end'),
      async getTree() {
        return [{ children: [{ id: bar, folderType: 'bookmarks-bar' }, { id: mobile, folderType: 'mobile' }] }];
      },
      async get(id) {
        const parentId = { child: 'deep', deep: mobile, folder1: bar }[id];
        if (!parentId) throw Error('deleted');
        return [{ id, parentId }];
      },
      async getChildren() {
        return [{ id: 'old', title: 'Demo', url: 'https://EXAMPLE.org/a/?b=1&utm_x=foo&a=2#part' }];
      },
      async update(id, changes) { updates.push([id, { ...changes }]); },
    },
  };
  let now = Date.now();
  const context = { setTimeout: (fn,ms) => setTimeout(fn,ms).unref(), URL, URLSearchParams, Date: { now: () => now }, navigator: { userAgent: '' }, [browser === 'firefox' ? 'browser' : 'chrome']: api };
  vm.runInNewContext(outputFiles[0].text, context);
  const deliver = op_type => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Missing ACK')), 1500);
    context.sent = message => {
      clearTimeout(timer);
      resolve(message);
    };
    context.receive({ type: 'op', op: {
      op_type, op_id: 'op1', native_id: 'folder1', kind: 'folder', title: '人工智能', url: null,
    } });
  });
  const rejected = await deliver('rename');
  assert.equal(rejected.type, 'ack');
  assert.equal(rejected.ok, false);
  assert.equal(updates.length, 0);
  // An unsupported operation must never occupy the success cache.
  const accepted = await deliver('update');
  assert.equal(accepted.ok, true);
  assert.equal(accepted.new_native_id, 'folder1');
  assert.equal((await deliver('update')).ok, true);
  assert.deepEqual(updates, [['folder1', { title: '人工智能' }]]);
  listeners.begin();
  listeners.create('new', { title: 'test', parentId: bar, url: 'https://example.org' });
  listeners.end();
  listeners.update('folder1', { title: '人工智能' });
  now += 30_000;
  listeners.update('child', { title: 'ignored' });
  listeners.remove('child', { parentId: 'deep' });
  listeners.remove('missing', { parentId: 'gone' });
  await context.idle();
  assert.equal(storage.gogems_pending_ops.length, 1);
  assert.equal(storage.gogems_pending_ops[0].in_import_batch, true);
  const oldId = storage.gogems_pending_ops[0].op_id;
  listeners.create('next', { title: 'next', parentId: bar });
  await Promise.resolve();
  context.receive({ type: 'ack', ok: true, op_id: oldId });
  await context.idle();
  assert.deepEqual(storage.gogems_pending_ops.map(op => op.native_id), ['next']);
  const duplicate = await new Promise(resolve => {
    context.sent = resolve;
    context.receive({ type: 'op', op: {
      op_type: 'create', op_id: 'dup', parent_native_id: bar, kind: 'bookmark',
      title: 'Demo', url: 'https://example.org/a?a=2&b=1#part',
    } });
  });
  assert.equal(duplicate.new_native_id, 'old');
  api.bookmarks.update = async () => { throw Error('cancelled'); };
  const failed = await new Promise(resolve => {
    context.sent = resolve;
    context.receive({ type: 'op', op: {
      op_type: 'update', op_id: 'cancel', native_id: 'folder1', kind: 'folder', title: 'manual', url: null,
    } });
  });
  assert.equal(failed.ok, false);
  listeners.update('folder1', { title: 'manual' });
  await context.idle();
  assert.equal(storage.gogems_pending_ops.at(-1).title, 'manual');
  context.setConnected();
  await context.reportTopSitesIfPermitted();
  context.receive({ type: 'top_sites', auto_recommend: false, items: [] });
  await context.reportTopSitesIfPermitted();
  assert.equal(reads, 0);
  context.receive({ type: 'top_sites', auto_recommend: true, items: [] });
  await delay();
  assert.equal(reads, 1);
  console.log('PASS', browser, 'import capture, delayed echoes, ignored ancestry, concurrent ACK, URL reuse and private startup');
  console.log('PASS', browser, 'unsupported NACK, folder update and idempotent ACK replay');

  const other = browser === 'chrome' ? '2' : 'unfiled_____';
  const roots = [{id:bar,folderType:'bookmarks-bar',children:[]},
                 {id:other,folderType:'other',children:[]}];
  if (browser === 'firefox') roots.push({id:'menu________',children:[]});
  const writes = [];
  for (const method of ['create','remove','removeTree','move','update']) {
    api.bookmarks[method] = async () => { writes.push(method); };
  }
  api.bookmarks.getTree = async () => [{children:roots}];
  assert.equal(await context.bookmarksReady(),true);
  if (browser === 'chrome') {
    context.navigator.userAgent = 'Chrome/159.0';
    assert.equal(context.detectBrowserIdentity().browserKind, 'chromium');
    context.navigator.userAgentData = { brands: [{brand:'Google Chrome'}] };
    assert.equal(context.detectBrowserIdentity().browserKind, 'chrome');
  }
  for (const field of ['getChildren', 'onRemoved']) {
    const saved = api.bookmarks[field];
    delete api.bookmarks[field];
    assert.equal(await context.bookmarksReady(),false);
    api.bookmarks[field] = saved;
  }
  roots.at(-1).type = 'separator';
  assert.equal(await context.bookmarksReady(),false);
  delete roots.at(-1).type;
  api.permissions.contains = async () => false;
  assert.equal(await context.bookmarksReady(),false);
  api.permissions.contains = async () => true;
  roots[0].children.push({id:'folder'});
  assert.equal(await context.bookmarksReady(),false);
  await assert.rejects(context.exportWireTree());
  roots[0].children = [{id:'a',url:'https://example.org/'},{id:'a',url:'https://example.org/'}];
  assert.equal(await context.bookmarksReady(),false);
  roots.pop();
  roots[0].children = [];
  assert.equal(await context.bookmarksReady(),false);
  const pendingBefore = structuredClone(storage.gogems_pending_ops);
  const sent = [];
  context.sent = msg => sent.push(msg);
  for (const status of ['online','unverified_browser','pending_self_check','bookmarks_unavailable','connection_paused']) {
    await context.handleServerMessage({type:'auth_result',ok:true,status,browser_kind:'arc',endpoint_id:'blocked'});
    assert.ok(context.block());
    listeners.update('folder1',{title:'ignored'});
    await context.idle();
    assert.deepEqual(storage.gogems_pending_ops,pendingBefore);
  }
  assert.deepEqual(writes,[]);
  assert.deepEqual(sent,[]);
  console.log('PASS',browser,'read-only preflight, malformed trees, blocked sessions and zero writes');
}

// Opera-specific behavioral tests: proprietary custom roots excluded when folderType is present,
// incoming remove purges Opera Trash cleanly with zero echo, and local move-to-trash emits real-time remove.
{
  const { outputFiles } = await build({
    stdin: {
      contents: fs.readFileSync('src/background/index.ts', 'utf8') + `
        Object.assign(globalThis, {
          idle: async () => { await localEventQueue; await pendingWrites; },
          handleServerMessage, bookmarksReady, exportWireTree,
          setConnected: () => { authenticated = true; },
        });`,
      resolveDir: process.cwd() + '/src/background', loader: 'ts',
    },
    bundle: true, write: false, format: 'iife',
    define: { __GOGEMS_TARGET__: JSON.stringify('chrome') },
    plugins: [{
      name: 'isolated-transport',
      setup(ctx) {
        ctx.onResolve({ filter: /\/shared\/transport$/ }, () => ({ path: 'transport', namespace: 'fixture' }));
        ctx.onLoad({ filter: /.*/, namespace: 'fixture' }, () => ({
          contents: `export class DesktopTransport {
            constructor(callbacks) { globalThis.receive = callbacks.onMessage; }
            async connect() {}
            disconnect() {}
            isConnected() { return true; }
            send(msg) { globalThis.sent(msg); return true; }
          }`,
        }));
      },
    }],
  });
  const listeners = {};
  const listen = key => ({ addListener(fn) { listeners[key] = fn; } });
  const storage = {};
  const operaTree = [{
    id: '0',
    children: [
      { id: '1', title: '书签栏', folderType: 'bookmarks-bar', children: [
        { id: '10', parentId: '1', title: 'SyncedItem', url: 'https://synced.invalid/' },
        { id: '11', parentId: '1', title: 'UserDeleteItem', url: 'https://userdel.invalid/' },
      ] },
      { id: '2', title: '已导入的书签', folderType: 'other', children: [] },
      { id: '6', title: 'Speed Dials', children: [{ id: '60', parentId: '6', title: 'Ad', url: 'https://ad.invalid/' }] },
      { id: '9', title: '回收站', children: [] },
    ],
  }];
  const findNode = (id, list = operaTree[0].children) => {
    for (const n of list) {
      if (n.id === id) return n;
      if (n.children) { const hit = findNode(id, n.children); if (hit) return hit; }
    }
    return null;
  };
  const detachNode = (id, list = operaTree[0].children) => {
    for (let i = 0; i < list.length; i++) {
      if (list[i].id === id) return list.splice(i, 1)[0];
      if (list[i].children) { const hit = detachNode(id, list[i].children); if (hit) return hit; }
    }
    return null;
  };
  let removeCalls = 0;
  const api = {
    alarms: { onAlarm: listen('alarm'), create() {} },
    storage: { local: {
      async remove(k) { delete storage[k]; },
      async get() { return structuredClone(storage); },
      async set(v) { Object.assign(storage, structuredClone(v)); },
    } },
    permissions: { async contains() { return true; } },
    topSites: { async get() { return []; } },
    runtime: { onMessage: listen('message'), async sendMessage() {} },
    bookmarks: {
      onCreated: listen('create'), onChanged: listen('update'), onMoved: listen('move'), onRemoved: listen('remove'),
      async getTree() { return structuredClone(operaTree); },
      async get(id) {
        const hit = findNode(id);
        if (!hit) throw new Error('not found');
        return [structuredClone(hit)];
      },
      async getChildren(id) { return structuredClone(findNode(id)?.children ?? []); },
      async create() {}, async update() {}, async move() {}, async remove() {},
      async removeTree(id) {
        removeCalls++;
        const node = detachNode(id);
        if (!node) throw new Error('not found');
        if (node.parentId !== '9') {
          const oldParentId = node.parentId;
          node.parentId = '9';
          operaTree[0].children.find(r => r.id === '9').children.push(node);
          listeners.move(id, { oldParentId, parentId: '9', index: 0 });
        } else {
          listeners.remove(id, { parentId: '9', node });
        }
      },
    },
  };
  const sent = [];
  const context = {
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(),
    URL, URLSearchParams, Date,
    navigator: { userAgent: 'Mozilla/5.0 Chrome/159.0.0.0 Safari/537.36 OPR/142.0.0.0' },
    chrome: api,
    sent: (m) => sent.push(m),
  };
  vm.runInNewContext(outputFiles[0].text, context);
  context.setConnected();
  assert.equal(await context.bookmarksReady(), true);
  const exported = await context.exportWireTree();
  assert.deepEqual(Array.from(exported, n => n.native_id).sort(), ['10', '11'], 'Opera Speed Dials & Trash must be excluded');

  // 1. Incoming desktop remove purges Opera Trash via 2nd removeTree and emits ZERO echo ops
  await new Promise((resolve) => {
    context.sent = (m) => { sent.push(m); if (m.type === 'ack') resolve(m); };
    context.receive({ type: 'op', op: { op_type: 'remove', op_id: 'op-del-10', native_id: '10', gid: 'g-10' } });
  });
  await context.idle();
  assert.equal(removeCalls, 2, 'Opera remove should purge Trash on 2nd removeTree call');
  assert.equal(operaTree[0].children.find(r => r.id === '9').children.length, 0, 'Opera Trash must stay empty');
  assert.equal(sent.filter(m => m.type !== 'ack').length, 0, 'Opera move-to-trash echo must be suppressed');

  // 2. Local user delete in Opera (move into Trash id=9) emits real-time op_type=remove without leaking Trash id
  sent.length = 0;
  context.sent = (m) => sent.push(m);
  listeners.move('11', { oldParentId: '1', parentId: '9', index: 0 });
  await context.idle();
  const opMsg = sent.find(m => m.type === 'op');
  assert.ok(opMsg && opMsg.op.op_type === 'remove' && opMsg.op.native_id === '11', 'Local move-to-trash must emit remove op');
  assert.equal(opMsg.op.parent_native_id, '1', 'Must not leak excluded Trash root id');
  console.log('PASS opera custom root exclusion, Trash double-remove purge & real-time delete');
}
