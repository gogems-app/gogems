import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const filename = new URL('../src/background/index.ts', import.meta.url);
const source = ts.createSourceFile('background.ts', fs.readFileSync(filename, 'utf8'), ts.ScriptTarget.Latest, true);
const handler = source.statements.find(
  (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === 'handleDesktopSearchWeb'
);
assert.ok(handler, 'desktop browser search handler exists');
const compiled = ts.transpileModule(handler.getText(source), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

function createHandler(search, windows, browser = 'chrome') {
  const replies = [];
  const context = vm.createContext({
    Error,
    extApi: { search, windows },
    TARGET_BROWSER: browser,
    PROTOCOL_VERSION: 1,
    transport: { send: (reply) => replies.push(reply) },
  });
  vm.runInContext(compiled, context);
  return { run: context.handleDesktopSearchWeb, replies };
}

const request = { req_id: 'test-search', query: '测试 & Bing + 搜索' };
let finishFocus;
const pendingFocus = new Promise((resolve) => { finishFocus = resolve; });
const queries = [];
const slowFocus = createHandler(
  { query: async (query) => { queries.push(query); } },
  { getLastFocused: () => pendingFocus, update: async () => {} }
);
const completion = slowFocus.run(request);
await new Promise((resolve) => setImmediate(resolve));
assert.equal(slowFocus.replies.length, 1, 'search is acknowledged while window focus is pending');
assert.equal(slowFocus.replies[0].ok, true);
assert.equal(queries[0].text, request.query);
assert.equal(queries[0].disposition, 'NEW_TAB');
finishFocus({ id: 1 });
await completion;
assert.equal(slowFocus.replies.length, 1, 'focus completion never sends a duplicate acknowledgement');

const brokenFocus = createHandler(
  { query: async () => {} },
  { getLastFocused: async () => { throw new Error('focus unavailable'); } }
);
await brokenFocus.run(request);
assert.equal(brokenFocus.replies[0].ok, true, 'focus failure preserves successful search');

const failedSearch = createHandler(
  { query: async () => { throw new Error('search rejected'); } },
  { getLastFocused: async () => { assert.fail('failed search must skip focus'); } }
);
await failedSearch.run(request);
assert.equal(failedSearch.replies[0].ok, false);
assert.equal(failedSearch.replies[0].error, 'search rejected');

const unavailable = createHandler({}, {});
await unavailable.run(request);
assert.equal(unavailable.replies[0].error, 'browser_search_unavailable');

const firefoxQueries = [];
const firefox = createHandler(
  { search: async (query) => { firefoxQueries.push(query); } },
  { getLastFocused: async () => null },
  'firefox'
);
await firefox.run(request);
assert.equal(firefox.replies[0].ok, true);
assert.equal(firefoxQueries[0].query, request.query);
console.log('PASS browser-default search acknowledgement, slow/failed focus, API rejection, unavailable API and Firefox fallback');
