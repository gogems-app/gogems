import assert from 'node:assert/strict';
import { treeDigest, subtreeDigest, removeChecked } from '../src/shared/treeVerification.ts';
const home = { native_id: '34', parent_native_id: null, root_key: 'bar', kind: 'bookmark',
  title: 'Home', url: 'https://homepage.example/', index: 0, date_added: null };
const folder = { ...home, native_id: '2', title: 'Folder', url: null, kind: 'folder' };
const child = { ...home, parent_native_id: '2' };
assert.equal(await treeDigest([home]), '0614fb28c6f50135f18a1ee26ef83c4279cfca6c56febe61e18ec2aad4ba91d9');
assert.equal(await treeDigest([folder, child]), await treeDigest([{...child, parent_native_id: '77'}, {...folder, native_id: '77'}]));
assert.notEqual(await treeDigest([home]), await treeDigest([{...home, index: 1}]));
const expected = await subtreeDigest([folder, child], '2');
assert.equal(expected, '5d863959e4e4f692407b350434b10edeb3572d262e5065e9ef150740fc34f5a3');
const raw = async () => [{id:'root', children:[{id:'2'}]}];
let called = 0;
const remove = async () => { called++; };
await removeChecked('2', expected, async () => [child, folder], raw, remove);
assert.equal(called, 1);
for (const tree of [[folder], [folder, {...child, title:'changed'}], [folder, child, {...child, native_id:'new'}]]) {
  await assert.rejects(removeChecked('2', expected, async () => tree, raw, remove), /PREVIEW_STALE/);
}
assert.equal(called, 1);
const denied = async () => { throw new Error('permission denied'); };
await assert.rejects(removeChecked('2', undefined, async () => [], raw, denied), /permission denied/);
await removeChecked('2', undefined, async () => [], async () => [{id:'root'}], denied);
await assert.rejects(removeChecked('2', undefined, async () => [], async () => [], denied));
console.log('PASS tree digests, stale subtree, real deletion errors and confirmed absence',expected);
