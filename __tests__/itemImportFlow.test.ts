import assert from 'node:assert/strict';
import {
  classifyApply,
  initialSelection,
  needsAck,
  parseStored,
  roleKind,
  shopOfKey,
  totalsOf,
  warningGroupsOf,
  type IShopOption,
} from '../components/ItemCatalog/ImportModal/flow';
import type { IImportReport } from '../services/itemImport.service';

let failed = false;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (error) {
    failed = true;
    console.error(`FAIL  ${name}\n`, error);
  }
};

const shops = [
  { id: 't17', title: 'A', format: 'v2', count: 0 },
  { id: 't18', title: 'B', format: 'v2', paused: 'obras', count: 3 },
  { id: 't20', title: 'C', format: 'legacy', count: 5 },
] as IShopOption[];

test('first time selects every open shop', () => {
  assert.deepEqual(initialSelection(shops, null), ['t17', 't20']);
});
test('remembers the last choice, dropping paused/unknown shops', () => {
  assert.deepEqual(initialSelection(shops, ['t20', 't18', 'zz']), ['t20']);
});
test('empty remembered choice falls back to all', () => {
  assert.deepEqual(initialSelection(shops, ['zz']), ['t17', 't20']);
});
test('parseStored tolerates junk', () => {
  assert.equal(parseStored('{'), null);
  assert.equal(parseStored('{"a":1}'), null);
  assert.deepEqual(parseStored('["t17",3]'), ['t17']);
});
test('classifyApply', () => {
  const r = (ok: boolean, status: number, code?: string) =>
    classifyApply({ ok, status, data: { code } }).kind;
  assert.equal(r(true, 200), 'done');
  assert.equal(r(false, 409, 'preview-expired'), 'expired');
  assert.equal(r(false, 409, 'plan-changed'), 'changed');
  assert.equal(r(false, 409), 'busy');
  assert.equal(r(false, 0), 'partial');
  assert.equal(r(false, 500), 'partial');
  assert.equal(r(false, 503), 'partial');
  assert.equal(r(false, 400), 'rejected');
  assert.equal(r(false, 401), 'rejected');
  assert.equal(r(false, 403), 'rejected');
  assert.equal(r(false, 404), 'rejected');
});
test('shopOfKey and roleKind', () => {
  assert.equal(shopOfKey('t17:espadas:x'), 't17');
  assert.equal(shopOfKey('foo'), null);
  assert.equal(roleKind(null), 'own');
  assert.equal(roleKind('damage'), 'sheet');
  assert.equal(roleKind('price'), 'system');
});

const ent = (details: unknown[] = []) => ({ details });
const report = (over: Record<string, unknown>) =>
  ({
    categories: ent(),
    effects: ent(),
    items: ent(),
    columns: [],
    sheetImpact: [],
    blockedShops: [],
    shops: [],
    droppedEffects: [],
    cellWarnings: [],
    ...over,
  }) as unknown as IImportReport;
const d = (status: string, key: string) => ({
  status,
  key,
  name: key,
  group: 'g',
  changes: [],
});

test('totals: nothing vs something', () => {
  assert.equal(totalsOf(report({})).nothing, true);
  const t = totalsOf(
    report({
      items: ent([d('created', 't17:a:b'), d('offShop', 't17:a:c')]),
      columns: [{ action: 'create' }, { action: 'kept' }],
    })
  );
  assert.equal(t.toApply, 2);
  assert.equal(t.columnWrites, 1);
  assert.equal(t.columnsKept, 1);
  assert.equal(needsAck(t), true);
  assert.equal(
    totalsOf(report({ columns: [{ action: 'update' }] })).nothing,
    false
  );
});
test('warning groups split by type', () => {
  const g = warningGroupsOf(report({ droppedEffects: ['x (y)'] }), [
    { type: 'cell-invalid', message: 'm', item: 'i', category: 'c' },
    { type: 'tier-count', message: 'n' },
    { type: 'duplicate-effect', message: 'o' },
  ]);
  assert.equal(g.cells.length, 1);
  assert.equal(g.items.length, 1);
  assert.equal(g.dropped.length, 1);
  assert.equal(g.total, 3);
});

if (failed) process.exit(1);
