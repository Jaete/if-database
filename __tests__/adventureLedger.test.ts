import assert from 'node:assert/strict';
import {
  ENTRY_ITEMS_MAX,
  GIL_GRANT_MAX,
  ITEM_QTY_MAX,
  REASON_MAX,
  XP_MAX,
  ledgerSeal,
  parseBonus,
  parseGilOverrides,
  parseLedgerInput,
  parseXpSources,
  participantTotals,
  roundSources,
  type ILedgerEntryLike,
} from '../lib/adventureLedger';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const id = (n: number) => String(n).padStart(24, 'a');
const bad = (raw: unknown) => {
  const r = parseLedgerInput(raw);
  assert.equal(r.ok, false, JSON.stringify(raw));
};
const xpIn = (xp: unknown, extra = {}) => ({
  kind: 'xp',
  reason: 'Combate',
  recipients: [{ playerId: id(1), xp }],
  ...extra,
});
const item = (n: number, qty = 1) => ({ itemId: id(n), name: `I${n}`, qty });

test('xp: válido, motivo aparado', () => {
  const r = parseLedgerInput(xpIn(50, { reason: '  Combate  ' }));
  assert.ok(r.ok);
  if (r.ok) {
    assert.equal(r.value.reason, 'Combate');
    assert.equal(r.value.recipients[0].xp, 50);
  }
});

test('xp: limites, motivo e tipo', () => {
  bad(xpIn(0));
  bad(xpIn(-1));
  bad(xpIn(1.5));
  bad(xpIn(XP_MAX + 1));
  assert.ok(parseLedgerInput(xpIn(XP_MAX)).ok);
  bad(xpIn(5, { reason: '   ' }));
  bad(xpIn(5, { reason: undefined }));
  bad(xpIn(5, { reason: 'a'.repeat(REASON_MAX + 1) }));
  assert.ok(parseLedgerInput(xpIn(5, { reason: 'a'.repeat(REASON_MAX) })).ok);
  bad({ ...xpIn(5), kind: 'gil' });
  bad({ ...xpIn(5), recipients: [] });
  bad({
    kind: 'xp',
    reason: 'x',
    recipients: [{ playerId: id(1), xp: 5, gil: 3 }],
  });
});

test('recebedor repetido ou inválido', () => {
  bad({
    kind: 'xp',
    reason: 'x',
    recipients: [
      { playerId: id(1), xp: 5 },
      { playerId: id(1), xp: 6 },
    ],
  });
  bad({ kind: 'xp', reason: 'x', recipients: [{ playerId: 'zz', xp: 5 }] });
});

test('chaves perigosas', () => {
  bad(
    JSON.parse('{"__proto__":{"a":1},"kind":"xp","reason":"x","recipients":[]}')
  );
  bad({
    kind: 'xp',
    reason: 'x',
    recipients: [JSON.parse(`{"playerId":"${id(1)}","xp":5,"constructor":1}`)],
  });
  assert.equal(
    parseBonus(JSON.parse('{"__proto__":{"xp":1,"reason":"a"}}')).ok,
    false
  );
  assert.equal(parseGilOverrides(JSON.parse('{"__proto__":1}')).ok, false);
  assert.equal(({} as Record<string, unknown>).xp, undefined);
});

test('item: soma repetidos, só gil, vazio recusado', () => {
  const r = parseLedgerInput({
    kind: 'item',
    recipients: [{ playerId: id(1), items: [item(5, 2), item(5, 3), item(6)] }],
  });
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.value.recipients[0].items, [item(5, 5), item(6)]);
    assert.equal(r.value.reason, undefined);
  }
  const g = parseLedgerInput({
    kind: 'item',
    recipients: [{ playerId: id(1), gil: 100 }],
  });
  assert.ok(g.ok);
  bad({ kind: 'item', recipients: [{ playerId: id(1) }] });
  bad({ kind: 'item', recipients: [{ playerId: id(1), gil: 0, items: [] }] });
  bad({
    kind: 'item',
    recipients: [{ playerId: id(1), gil: GIL_GRANT_MAX + 1 }],
  });
  assert.ok(
    parseLedgerInput({
      kind: 'item',
      recipients: [{ playerId: id(1), gil: GIL_GRANT_MAX }],
    }).ok
  );
  bad({ kind: 'item', recipients: [{ playerId: id(1), items: [item(5, 0)] }] });
  bad({
    kind: 'item',
    recipients: [{ playerId: id(1), items: [item(5, ITEM_QTY_MAX), item(5)] }],
  });
  bad({ kind: 'item', recipients: [{ playerId: id(1), xp: 3, gil: 1 }] });
});

test('item: 20 linhas por recebedor', () => {
  const mk = (n: number) => Array.from({ length: n }, (_, i) => item(i + 1));
  const run = (n: number) =>
    parseLedgerInput({
      kind: 'item',
      recipients: [{ playerId: id(1), items: mk(n) }],
    }).ok;
  assert.equal(run(ENTRY_ITEMS_MAX), true);
  assert.equal(run(ENTRY_ITEMS_MAX + 1), false);
});

const entry = (
  n: number,
  over: Partial<ILedgerEntryLike> &
    Pick<ILedgerEntryLike, 'kind' | 'recipients'>
): ILedgerEntryLike => ({ _id: id(100 + n), rev: 1, status: 'open', ...over });

test('participantTotals', () => {
  const entries = [
    entry(1, {
      kind: 'xp',
      reason: 'Combate',
      recipients: [
        { playerId: id(1), xp: 50 },
        { playerId: id(2), xp: 50 },
      ],
    }),
    entry(2, {
      kind: 'item',
      recipients: [
        {
          playerId: id(1),
          gil: 100,
          items: [{ itemId: id(9), name: 'Poção', qty: 2 }],
        },
      ],
    }),
    entry(3, {
      kind: 'item',
      recipients: [
        {
          playerId: id(1),
          gil: 50,
          items: [{ itemId: id(9), name: 'Poção', qty: 1 }],
        },
      ],
    }),
    entry(4, {
      kind: 'xp',
      reason: 'Velho',
      status: 'settled',
      recipients: [{ playerId: id(1), xp: 999 }],
    }),
  ];
  const t = participantTotals({
    entries,
    receipt: { xpAll: 300, xpOverrides: { [id(2)]: 200 }, line: 'Missão' },
    bonus: { [id(1)]: { xp: 10, reason: 'Ideia boa' } },
    gilAll: 1000,
    gilOverrides: { [id(2)]: 0 },
    playerIds: [id(3)],
  });
  assert.equal(t[id(1)].xp, 360);
  assert.deepEqual(t[id(1)].xpLines, [
    { line: 'Missão', value: 300 },
    { line: 'Combate', value: 50 },
    { line: 'Ideia boa', value: 10 },
  ]);
  assert.equal(t[id(1)].gil, 1150);
  assert.deepEqual(t[id(1)].items, [{ itemId: id(9), name: 'Poção', qty: 3 }]);
  assert.equal(t[id(2)].xp, 250);
  assert.equal(t[id(2)].gil, 0);
  assert.equal(t[id(3)].xp, 300);
  assert.equal(t[id(3)].gil, 1000);
  assert.deepEqual(t[id(3)].xpLines, [{ line: 'Missão', value: 300 }]);
});

test('ledgerSeal', () => {
  const a = entry(1, { kind: 'xp', recipients: [] });
  const b = entry(2, { kind: 'xp', recipients: [], rev: 3 });
  const s = entry(3, { kind: 'xp', recipients: [], status: 'settled' });
  assert.equal(ledgerSeal([a, b, s]), ledgerSeal([s, b, a]));
  assert.ok(!ledgerSeal([a, b, s]).includes(String(s._id)));
  assert.notEqual(ledgerSeal([a, b]), ledgerSeal([a, { ...b, rev: 4 }]));
  assert.equal(ledgerSeal([]), '');
});

test('parseBonus', () => {
  const ok = parseBonus({ [id(1)]: { xp: 20, reason: ' Roleplay ' } });
  assert.ok(ok.ok);
  if (ok.ok) assert.equal(ok.value[id(1)].reason, 'Roleplay');
  for (const b of [
    { xp: 20, reason: '' },
    { xp: 20, reason: '  ' },
    { xp: 20 },
    { xp: 0, reason: 'x' },
    { xp: 5, reason: 'a'.repeat(REASON_MAX + 1) },
  ]) {
    assert.equal(parseBonus({ [id(1)]: b }).ok, false);
  }
  assert.equal(parseBonus({ nope: { xp: 1, reason: 'x' } }).ok, false);
  assert.ok(parseBonus(undefined).ok);
});

test('parseGilOverrides', () => {
  const ok = parseGilOverrides({ [id(1)]: 0, [id(2)]: GIL_GRANT_MAX });
  assert.ok(ok.ok);
  assert.equal(parseGilOverrides({ [id(1)]: -1 }).ok, false);
  assert.equal(parseGilOverrides({ [id(1)]: GIL_GRANT_MAX + 1 }).ok, false);
  assert.equal(parseGilOverrides({ [id(1)]: 1.5 }).ok, false);
  assert.equal(parseGilOverrides({ x: 1 }).ok, false);
});

test('participantTotals: cada XP, gil e item sai com a sua origem', () => {
  const entries: ILedgerEntryLike[] = [
    {
      _id: id(50),
      rev: 1,
      status: 'open',
      kind: 'xp',
      reason: 'Chefe',
      forumPostId: 77,
      recipients: [{ playerId: id(1), xp: 100 }],
    },
    {
      _id: id(51),
      rev: 1,
      status: 'open',
      kind: 'item',
      reason: 'Saque',
      forumPostId: 78,
      recipients: [
        {
          playerId: id(1),
          gil: 9,
          items: [{ itemId: id(7), name: 'Poção', qty: 2 }],
        },
      ],
    },
    {
      _id: id(52),
      rev: 1,
      status: 'settled',
      kind: 'xp',
      recipients: [{ playerId: id(1), xp: 999 }],
    },
  ];
  const t = participantTotals({
    entries,
    receipt: { xpAll: 300, xpOverrides: { [id(2)]: 150 }, line: 'Missão' },
    bonus: { [id(1)]: { xp: 20, reason: 'Heroísmo' } },
    gilAll: 50,
    gilOverrides: { [id(2)]: 5 },
    playerIds: [id(1), id(2)],
  });
  assert.deepEqual(t[id(1)].xpOrigins, [
    { line: 'Missão', value: 300, scope: 'group', kind: 'source' },
    {
      line: 'Chefe',
      value: 100,
      scope: 'individual',
      kind: 'entry',
      entryId: id(50),
      forumPostId: 77,
    },
    { line: 'Heroísmo', value: 20, scope: 'individual', kind: 'bonus' },
  ]);
  // Same values as the legacy lines the sheet diary receives.
  assert.deepEqual(
    t[id(1)].xpOrigins.map((o) => [o.line, o.value]),
    t[id(1)].xpLines.map((l) => [l.line, l.value])
  );
  assert.deepEqual(t[id(1)].gilOrigins, [
    { value: 50, source: 'mission', scope: 'group' },
    {
      value: 9,
      source: 'entry',
      scope: 'individual',
      entryId: id(51),
      forumPostId: 78,
      reason: 'Saque',
    },
  ]);
  assert.equal(t[id(1)].gil, 59);
  assert.deepEqual(t[id(1)].itemOrigins, [
    { itemId: id(7), name: 'Poção', qty: 2, entryId: id(51), forumPostId: 78 },
  ]);
  // Individual adjustments are not the group's.
  assert.equal(t[id(2)].xpOrigins[0].scope, 'individual');
  assert.deepEqual(t[id(2)].gilOrigins, [
    { value: 5, source: 'mission', scope: 'individual' },
  ]);
});

test('roundSources: recibo, gil da missão e lançamentos (por valor)', () => {
  const entries: ILedgerEntryLike[] = [
    {
      _id: id(60),
      rev: 1,
      status: 'open',
      kind: 'xp',
      reason: 'Ideia',
      forumPostId: 5,
      recipients: [
        { playerId: id(1), xp: 10 },
        { playerId: id(2), xp: 10 },
        { playerId: id(3), xp: 30 },
      ],
    },
    {
      _id: id(61),
      rev: 1,
      status: 'open',
      kind: 'item',
      recipients: [
        {
          playerId: id(1),
          gil: 4,
          items: [{ itemId: id(7), name: 'Poção', qty: 3 }],
        },
      ],
    },
  ];
  const src = roundSources({
    entries,
    xpAll: 200,
    receiptLabel: 'Missão',
    gilAll: 20,
    playerIds: [id(1), id(2), id(3)],
  });
  assert.deepEqual(
    src.map((s) => [s.kind, s.unit, s.value, s.recipients]),
    [
      ['source', 'xp', 200, 'all'],
      ['source', 'gil', 20, 'all'],
      ['entry', 'xp', 10, [id(1), id(2)]],
      ['entry', 'xp', 30, [id(3)]],
      ['entry', 'gil', 4, [id(1)]],
      ['entry', 'item', 3, [id(1)]],
    ]
  );
  assert.equal(src[2].entryId, id(60));
  assert.equal(src[2].forumPostId, 5);
  assert.equal(
    roundSources({ entries: [], xpAll: 0, playerIds: [id(1)] }).length,
    0
  );
});

test('parseXpSources: nome 1-60, valor inteiro >= 0, até 10', () => {
  const ok = parseXpSources([
    { label: ' Missão rank C ', value: 750 },
    { label: 'Exploração', value: 0 },
  ]);
  assert.ok(ok.ok);
  assert.deepEqual(ok.ok && ok.value, [
    { line: 'Missão rank C', value: 750 },
    { line: 'Exploração', value: 0 },
  ]);
  for (const raw of [
    'x',
    [{ label: '', value: 1 }],
    [{ label: 'a'.repeat(61), value: 1 }],
    [{ label: 'a', value: -1 }],
    [{ label: 'a', value: 1.5 }],
    [{ label: 'a', value: XP_MAX + 1 }],
    [{ label: 5, value: 1 }],
    Array.from({ length: 11 }, () => ({ label: 'a', value: 1 })),
  ]) {
    assert.equal(parseXpSources(raw).ok, false, JSON.stringify(raw));
  }
  assert.ok(
    parseXpSources(Array.from({ length: 10 }, () => ({ label: 'a', value: 1 })))
      .ok
  );
});

test('participantTotals e roundSources: várias fontes do grupo', () => {
  const sources = [
    { line: 'Missão rank C', value: 750 },
    { line: 'Exploração', value: 500 },
  ];
  const t = participantTotals({
    entries: [],
    receipt: {
      xpAll: 1250,
      xpOverrides: { [id(2)]: 200 },
      line: 'ignorado',
      sources,
    },
    playerIds: [id(1), id(2)],
  });
  assert.deepEqual(
    t[id(1)].xpOrigins.map((o) => [o.line, o.value, o.scope]),
    [
      ['Missão rank C', 750, 'group'],
      ['Exploração', 500, 'group'],
    ]
  );
  assert.equal(t[id(1)].xp, 1250);
  assert.deepEqual(
    t[id(1)].xpLines.map((l) => [l.line, l.value]),
    [
      ['Missão rank C', 750],
      ['Exploração', 500],
    ]
  );
  // A replaced value is one line of the character's own.
  assert.deepEqual(
    t[id(2)].xpOrigins.map((o) => [o.line, o.value, o.scope]),
    [['ignorado', 200, 'individual']]
  );
  const src = roundSources({
    entries: [],
    xpAll: 1250,
    xpSources: sources,
    playerIds: [id(1), id(2)],
  });
  assert.deepEqual(
    src.map((s) => [s.line, s.value, s.scope, s.recipients]),
    [
      ['Missão rank C', 750, 'group', 'all'],
      ['Exploração', 500, 'group', 'all'],
    ]
  );
});

console.log(`\n${passed} testes passaram`);
