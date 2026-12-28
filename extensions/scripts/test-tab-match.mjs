import assert from 'node:assert/strict';
import {
  classifyMatchMode,
  matchTabUrl,
  findBestMatchingTab,
  isBlankNewTabUrl,
} from '../src/shared/tabMatch.ts';

// 1. classifyMatchMode：两档自动判定
assert.equal(classifyMatchMode('https://feishu.cn/'), 'origin');
assert.equal(classifyMatchMode('https://chatgpt.com'), 'origin');
assert.equal(classifyMatchMode('https://mail.google.com/?utm_source=nav&fbclid=1'), 'origin');
assert.equal(classifyMatchMode('https://feishu.cn/#top'), 'origin');

assert.equal(classifyMatchMode('https://github.com/golang/go'), 'exact');
assert.equal(classifyMatchMode('https://github.com/golang/go/issues/12345'), 'exact');
assert.equal(classifyMatchMode('https://example.com/?tab=billing'), 'exact');
assert.equal(classifyMatchMode('https://app.example.com/#/orders'), 'exact');
assert.equal(classifyMatchMode('https://app.example.com/#!users'), 'exact');

// 2. origin 模式：完整根地址优先 (rank 0/1)，再回退同站精确 host (rank 2) 和忽略 www. (rank 3)，绝不跨业务子域
assert.equal(matchTabUrl('https://feishu.cn/', 'https://feishu.cn/', 'origin'), 0);
assert.equal(matchTabUrl('https://feishu.cn/', 'https://www.feishu.cn/', 'origin'), 1);
assert.equal(matchTabUrl('https://feishu.cn/', 'https://feishu.cn/messenger/', 'origin'), 2);
assert.equal(matchTabUrl('https://feishu.cn/', 'http://www.feishu.cn/messenger/123', 'origin'), 3);
assert.equal(matchTabUrl('https://mail.google.com/', 'https://docs.google.com/document/d/1', 'origin'), null);
assert.equal(matchTabUrl('https://feishu.cn/', 'https://feishu.cn:8443/app', 'origin'), null);

// 3. exact 模式：FR-10 规范化 + 忽略 http/https + SPA 路由严格隔离 + 普通锚点兼容
assert.equal(
  matchTabUrl(
    'https://github.com/golang/go/issues/12345',
    'http://GITHUB.COM/golang/go/issues/12345/?utm_source=x&gclid=9',
    'exact'
  ),
  0
);
assert.equal(
  matchTabUrl('https://github.com/golang/go', 'https://github.com/golang/go/issues', 'exact'),
  null
);
assert.equal(
  matchTabUrl('https://app.example.com/#/orders', 'https://app.example.com/#/users', 'exact'),
  null
);
assert.equal(
  matchTabUrl('https://app.example.com/#/orders', 'https://app.example.com/#/orders', 'exact'),
  0
);
assert.equal(
  matchTabUrl('https://github.com/golang/go', 'https://github.com/golang/go#readme', 'exact'),
  1
);
assert.equal(
  matchTabUrl('https://github.com/golang/go#install', 'https://github.com/golang/go#install', 'exact'),
  0
);
assert.equal(
  matchTabUrl('https://github.com/golang/go#install', 'https://github.com/golang/go#readme', 'exact'),
  1
);

// 4. findBestMatchingTab：过滤无痕、支持 pendingUrl、按 精度 > 焦点窗口 > pinned > lastAccessed 排序
const tabs = [
  { id: 1, windowId: 10, url: 'https://example.com/a', incognito: true, lastAccessed: 9999 },
  { id: 2, windowId: 20, url: 'https://www.feishu.cn/docs', pinned: true, lastAccessed: 5000 },
  { id: 3, windowId: 20, url: 'https://feishu.cn/chat', pinned: false, lastAccessed: 1000 },
  { id: 4, windowId: 30, pendingUrl: 'https://loading.example.com/page', lastAccessed: 2000 },
];
// 仅在无痕窗口打开时不命中
assert.equal(findBestMatchingTab(tabs, 20, 'https://example.com/a', 'exact'), null);
// 精确 host (rank 0) 优于 www. (rank 1)
assert.equal(findBestMatchingTab(tabs, 20, 'https://feishu.cn/', 'origin')?.id, 3);
// pendingUrl 命中防连击
assert.equal(findBestMatchingTab(tabs, 20, 'https://loading.example.com/page', 'exact')?.id, 4);

// 同 rank 下：当前焦点窗口 > pinned > lastAccessed
const tabs2 = [
  { id: 11, windowId: 1, url: 'https://github.com/a/b', pinned: true, lastAccessed: 9000 },
  { id: 12, windowId: 2, url: 'https://github.com/a/b', pinned: false, lastAccessed: 1000 },
  { id: 13, windowId: 2, url: 'https://github.com/a/b', pinned: true, lastAccessed: 500 },
];
assert.equal(findBestMatchingTab(tabs2, 2, 'https://github.com/a/b', 'exact')?.id, 13);

// 5. v0.7.8：同时打开 docs.google.com/ 与更新访问的一篇文档时，优先选中根地址；关闭根地址后回退最近访问的同站文档；具体内页绝不切同站其他内页
const docsTabs = [
  { id: 101, windowId: 1, url: 'https://docs.google.com/', pinned: false, lastAccessed: 1000 },
  { id: 102, windowId: 1, url: 'https://docs.google.com/document/d/newer', pinned: true, lastAccessed: 9000 },
  { id: 103, windowId: 1, url: 'https://docs.google.com/document/d/older', pinned: false, lastAccessed: 3000 },
  { id: 104, windowId: 1, url: 'https://docs.google.com/', incognito: true, lastAccessed: 99999 },
];
assert.equal(findBestMatchingTab(docsTabs, 1, 'https://docs.google.com/')?.id, 101);
assert.equal(findBestMatchingTab(docsTabs.slice(1), 1, 'https://docs.google.com/')?.id, 102);
// 关闭 pinned 的 102 后，在剩余无 pinned 文档间按 lastAccessed 决胜
const docsDocsOnly = [
  { id: 201, windowId: 1, url: 'https://docs.google.com/document/d/a', lastAccessed: 2000 },
  { id: 202, windowId: 1, url: 'https://docs.google.com/document/d/b', lastAccessed: 8000 },
];
assert.equal(findBestMatchingTab(docsDocsOnly, 1, 'https://docs.google.com/')?.id, 202);
// 缺少 lastAccessed 时用焦点窗口决胜
const docsNoTime = [
  { id: 301, windowId: 1, url: 'https://docs.google.com/document/d/a' },
  { id: 302, windowId: 2, url: 'https://docs.google.com/document/d/b' },
];
assert.equal(findBestMatchingTab(docsNoTime, 2, 'https://docs.google.com/')?.id, 302);
// 具体内页书签绝不切到同站其他内页
assert.equal(findBestMatchingTab(docsTabs, 1, 'https://docs.google.com/document/d/target'), null);

// 6. isBlankNewTabUrl
assert.equal(isBlankNewTabUrl('chrome://newtab/'), true);
assert.equal(isBlankNewTabUrl('edge://newtab/'), true);
assert.equal(isBlankNewTabUrl('about:newtab'), true);
assert.equal(isBlankNewTabUrl('https://example.com/'), false);

console.log('✅ extension tabMatch.ts 全部 28 项 FR-14 匹配与优先级断言通过！');
