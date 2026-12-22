import assert from 'node:assert/strict';
import {
  buildItemBody,
  buildXpBody,
  describeXpChange,
  itemFormFromEntry,
  parseFreeXp,
  parseGil,
  rangeLabel,
  searchCatalog,
  splitLedgerByPost,
  xpBreakdown,
  type IGrantItemRow,
  type IGrantPerson,
} from '../lib/adventureGrantForm';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const id = (n: number) => String(n).padStart(24, 'a');
const people: IGrantPerson[] = [
  { id: id(1), name: 'Kael Veridian', level: 5 },
  { id: id(2), name: 'Lyra Thessaly', level: 6 },
];

test('parseFreeXp accepts dotted whole numbers and refuses the rest', () => {
  assert.deepEqual(parseFreeXp('1.250'), { n: 1250 });
  assert.ok('err' in parseFreeXp(''));
  assert.ok('err' in parseFreeXp('0'));
  assert.ok('err' in parseFreeXp('-5'));
  assert.ok('err' in parseFreeXp('2000000'));
});

test('source mode gives the same sources to all, creature by level', () => {
  const r = buildXpBody({
    mode: 'source',
    people,
    lines: [
      { line: 'Missão rank B', value: 1000 },
      { line: '3 criaturas nv 6', value: 0, creature: { lvl: 6, qty: 3 } },
    ],
    free: {},
    reason: 'Missão rank B, 3 criaturas nv 6',
    forumPostId: 6,
  });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.value.kind, 'xp');
  assert.equal(r.value.forumPostId, 6);
  const [a, b] = r.value.recipients;
  assert.ok((a.xp ?? 0) >= 1000 && (b.xp ?? 0) >= 1000);
});

test('source mode without sources and free mode errors', () => {
  const none = buildXpBody({
    mode: 'source',
    people,
    lines: [],
    free: {},
    reason: 'x',
  });
  assert.equal(none.ok, false);
  const free = buildXpBody({
    mode: 'free',
    people,
    lines: [],
    free: { [id(1)]: '50', [id(2)]: 'abc' },
    reason: 'x',
  });
  assert.equal(free.ok, false);
  if (!free.ok) assert.ok(free.rowErrors[id(2)]);
});

test('free mode needs a reason and people', () => {
  const noReason = buildXpBody({
    mode: 'free',
    people,
    lines: [],
    free: { [id(1)]: '50', [id(2)]: '60' },
    reason: '  ',
  });
  assert.equal(noReason.ok, false);
  const ok = buildXpBody({
    mode: 'free',
    people,
    lines: [],
    free: { [id(1)]: '50', [id(2)]: '60' },
    reason: 'Interpretação',
  });
  assert.ok(ok.ok);
  assert.equal(
    buildXpBody({ mode: 'free', people: [], lines: [], free: {}, reason: 'x' })
      .ok,
    false
  );
});

const potion = id(9);
const rows: IGrantItemRow[] = [
  { itemId: potion, name: 'Poção', qty: { [id(1)]: 2, [id(2)]: 0 } },
];

test('item body drops people with nothing and reports them', () => {
  const r = buildItemBody({ people, rows, gil: {}, reason: '' });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(r.value.recipients.length, 1);
  assert.deepEqual(r.dropped, [id(2)]);
  assert.equal(r.value.reason, undefined);
});

test('item body: gil only is valid, nothing at all is not', () => {
  const gilOnly = buildItemBody({
    people,
    rows: [],
    gil: { [id(2)]: '300' },
    reason: '',
  });
  assert.ok(gilOnly.ok);
  const nothing = buildItemBody({ people, rows: [], gil: {}, reason: '' });
  assert.equal(nothing.ok, false);
  const badGil = buildItemBody({
    people,
    rows,
    gil: { [id(1)]: '9x' },
    reason: '',
  });
  assert.equal(badGil.ok, false);
  assert.ok('err' in parseGil('2000000'));
});

test('item rows come back from an existing entry', () => {
  const form = itemFormFromEntry({
    recipients: [
      {
        playerId: id(1),
        gil: 100,
        items: [{ itemId: potion, name: 'Poção', qty: 3 }],
      },
      { playerId: id(2), items: [{ itemId: potion, name: 'Poção', qty: 1 }] },
    ],
  });
  assert.equal(form.rows.length, 1);
  assert.equal(form.rows[0].qty[id(1)], 3);
  assert.equal(form.gil[id(1)], '100');
  assert.deepEqual(form.selected, [id(1), id(2)]);
});

test('helpers: breakdown, range, change, split, search', () => {
  assert.equal(xpBreakdown([{ line: 'a', value: 1000 }], 5), '');
  assert.equal(
    xpBreakdown(
      [
        { line: 'a', value: 1000 },
        { line: 'b', value: 250 },
      ],
      5
    ),
    '1.000 + 250'
  );
  assert.equal(rangeLabel(5, 5), '5');
  assert.equal(rangeLabel(1600, 1900), '1.600 a 1.900');
  const name = (i: string) =>
    i === 'a' ? 'Kael X' : i === 'b' ? 'Lyra Y' : 'Sora Z';
  assert.equal(
    describeXpChange({ b: 150, c: 100 }, { a: 50, b: 200 }, name),
    'Kael entrou com +50; Lyra de +150 para +200; Sora saiu'
  );
  const s = splitLedgerByPost([{ forumPostId: 6 }, { forumPostId: 9 }, {}], 6);
  assert.equal(s.here.length, 1);
  assert.equal(s.others.length, 2);
  const items = [
    {
      _id: '1',
      name: 'Poção de Cura',
      kind: 'consumable',
      categoryKey: 'c',
      tier: 'E',
    },
    {
      _id: '2',
      name: 'Estalagem',
      kind: 'service',
      categoryKey: 'c',
      tier: 'E',
    },
    { _id: '3', name: 'Espada', kind: 'weapon', categoryKey: 'w', tier: 'D' },
  ];
  assert.equal(
    searchCatalog(items, { query: 'pocao', categoryKey: '', tiers: [] }).total,
    1
  );
  assert.equal(
    searchCatalog(items, { query: '', categoryKey: '', tiers: [] }).total,
    2
  );
  assert.equal(
    searchCatalog(items, { query: '', categoryKey: '', tiers: ['D'] }).list[0]
      ._id,
    '3'
  );
});

console.log(`\n${passed} passed`);
