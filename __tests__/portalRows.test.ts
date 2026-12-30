/**
 * Pure operations on the rows of the home (components/PortalEditor/rows.ts):
 * rows, kinds, removing and placing blocks, links to a block, "Mover para…"
 * and the remapping of paths. `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import type {
  IPortalBlock,
  IPortalContent,
  IPortalRow,
  PortalBlockType,
} from '../db/portal/portal';
import { PORTAL_CONTENT } from '../lib/portalContent';
import { PORTAL_BLOCK_ID } from '../lib/portalLimits';
import { validatePortalContent } from '../lib/portalValidate';
import {
  addRow,
  blockById,
  cloneBlock,
  compactRows,
  countLinksTo,
  findLinksTo,
  findLinksToRow,
  gapToIndex,
  listDestinations,
  locate,
  makeBlank,
  moveRow,
  nextBlockId,
  nextRowId,
  nudgeBlock,
  placeBlock,
  remapPaths,
  removeBlock,
  removeRow,
  restoreSnapshot,
  setRowKind,
  splitRow,
  swapSides,
  swapSlots,
  takenIds,
} from '../components/PortalEditor/rows';
import { PORTAL_BLOCK_DEFS } from '../components/PortalEditor/sections';

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const clone = <T>(value: T): T => structuredClone(value);
const base = (): IPortalContent => clone(PORTAL_CONTENT);

/** "s:guia p:aventuras|avisos p:_|x": kind and blocks, no row ids (new rows get random ones). */
const layout = (rows: readonly IPortalRow[]) =>
  rows
    .map((r) => `${r.kind[0]}:${r.blocks.map((b) => b?.id ?? '_').join('|')}`)
    .join(' ');

const BASE_LAYOUT =
  's:guia s:mundo p:aventuras|avisos p:personagens|eventos s:forum s:mapa';

/**
 * A pair with an empty slot where `blockId` was: what the user gets on purpose
 * ("Dupla", "Transformar em dupla"). Removing a block never leaves one.
 */
const hole = (rows: readonly IPortalRow[], blockId: string): IPortalRow[] =>
  rows.map((row) =>
    row.blocks.some((b) => b?.id === blockId)
      ? {
          ...row,
          blocks: row.blocks.map((b) => (b?.id === blockId ? null : b)),
        }
      : row
  );

const block = (id: string, type: PortalBlockType = 'news'): IPortalBlock =>
  makeBlank(type, id);

/** Every block id on the home, once each. */
const blockIds = (rows: readonly IPortalRow[]) =>
  rows.flatMap((r) => r.blocks.flatMap((b) => (b ? [b.id] : []))).sort();

/** Invariants every result must keep (the editor state, nulls allowed). */
const assertSound = (rows: readonly IPortalRow[], expectIds?: string[]) => {
  assert.ok(rows.length >= 1, 'at least one row');
  const rowIds = rows.map((r) => r.id);
  assert.equal(new Set(rowIds).size, rowIds.length, 'row ids unique');
  const ids = blockIds(rows);
  assert.equal(new Set(ids).size, ids.length, 'block ids unique');
  for (const row of rows) {
    assert.equal(row.blocks.length, row.kind === 'pair' ? 2 : 1, row.id);
    assert.ok(
      row.blocks.some((b) => b !== null),
      `${row.id} has a block`
    );
    if (row.kind === 'single') assert.notEqual(row.blocks[0], null, row.id);
  }
  if (expectIds) assert.deepEqual(ids, [...expectIds].sort());
};

test('the default home has the layout the tests rely on', () => {
  assert.equal(layout(base().rows), BASE_LAYOUT);
});

// ── Rows ──────────────────────────────────────────────────────────

test('addRow: single/pair, position, clamping, new ids', () => {
  const rows = base().rows;
  const end = addRow(rows, 'single');
  assert.equal(end.length, rows.length + 1);
  assert.deepEqual(end[end.length - 1].blocks, [null]);
  const top = addRow(rows, 'pair', 0);
  assert.equal(top[0].kind, 'pair');
  assert.deepEqual(top[0].blocks, [null, null]);
  assert.equal(top[1].id, rows[0].id);
  assert.equal(addRow(rows, 'single', 99).length, rows.length + 1);
  assert.equal(addRow(rows, 'single', -4)[0].blocks[0], null);
  assert.match(top[0].id, PORTAL_BLOCK_ID);
  assert.ok(!rows.some((r) => r.id === top[0].id));
  assert.equal(rows.length, 6, 'input untouched');
});

test('nextRowId avoids taken ids and follows the row id pattern', () => {
  for (let i = 0; i < 100; i += 1) {
    const id = nextRowId(['linha-1']);
    assert.match(id, /^linha-[a-z0-9]{8}$/);
    assert.match(id, PORTAL_BLOCK_ID);
  }
});

test('removeRow and moveRow', () => {
  const rows = base().rows;
  assert.equal(
    layout(removeRow(rows, 'linha-2')),
    's:guia p:aventuras|avisos p:personagens|eventos s:forum s:mapa'
  );
  assert.equal(removeRow(rows, 'nope'), rows);
  assert.equal(
    layout(moveRow(rows, 'linha-6', 0)),
    's:mapa s:guia s:mundo p:aventuras|avisos p:personagens|eventos s:forum'
  );
  assert.equal(
    layout(moveRow(rows, 'linha-1', 99)),
    's:mundo p:aventuras|avisos p:personagens|eventos s:forum s:mapa s:guia'
  );
  assert.equal(moveRow(rows, 'linha-3', 2), rows, 'same place: same array');
  assert.equal(moveRow(rows, 'nope', 0), rows);
});

test('gapToIndex + moveRow: dropping a row in a gap between rows', () => {
  const rows = base().rows;
  // Gap 0..6 around linha-3 (index 2): the gaps next to it change nothing.
  assert.equal(moveRow(rows, 'linha-3', gapToIndex(rows, 'linha-3', 2)), rows);
  assert.equal(moveRow(rows, 'linha-3', gapToIndex(rows, 'linha-3', 3)), rows);
  assert.equal(
    layout(moveRow(rows, 'linha-3', gapToIndex(rows, 'linha-3', 6))),
    's:guia s:mundo p:personagens|eventos s:forum s:mapa p:aventuras|avisos'
  );
  assert.equal(
    layout(moveRow(rows, 'linha-3', gapToIndex(rows, 'linha-3', 0))),
    'p:aventuras|avisos s:guia s:mundo p:personagens|eventos s:forum s:mapa'
  );
});

test('drag rules: loose onto loose pairs, full pair swaps, gap makes a single', () => {
  const rows = base().rows;
  // Onto a loose block: both in a new pair, the dropped one on the chosen side.
  assert.equal(
    layout(
      placeBlock(
        rows,
        { blockId: 'forum' },
        { kind: 'block', blockId: 'mapa', side: 1 }
      )
    ),
    's:guia s:mundo p:aventuras|avisos p:personagens|eventos p:mapa|forum'
  );
  // Onto a block of a full pair: they swap.
  assert.equal(
    layout(
      placeBlock(
        rows,
        { blockId: 'forum' },
        { kind: 'block', blockId: 'avisos', side: 1 }
      )
    ),
    's:guia s:mundo p:aventuras|forum p:personagens|eventos s:avisos s:mapa'
  );
  // Between rows: a new single row.
  assert.equal(
    layout(placeBlock(rows, { blockId: 'avisos' }, { kind: 'gap', index: 0 })),
    's:avisos s:guia s:mundo s:aventuras p:personagens|eventos s:forum s:mapa'
  );
});

test('setRowKind: single -> pair adds an empty slot on the right', () => {
  const rows = base().rows;
  const next = setRowKind(rows, 'linha-1', 'pair');
  assert.equal(next[0].kind, 'pair');
  assert.equal(next[0].blocks[0]?.id, 'guia');
  assert.equal(next[0].blocks[1], null);
  assert.equal(setRowKind(rows, 'linha-1', 'single'), rows, 'already single');
});

test('setRowKind: pair -> single only with an empty side', () => {
  const rows = base().rows;
  // Full pair: refuses (same array).
  assert.equal(setRowKind(rows, 'linha-3', 'single'), rows);
  // Left empty: the right block stays.
  const gapLeft = hole(rows, 'aventuras');
  assert.equal(gapLeft[2].blocks[0], null);
  const single = setRowKind(gapLeft, 'linha-3', 'single');
  assert.equal(single[2].kind, 'single');
  assert.deepEqual(
    single[2].blocks.map((b) => b?.id),
    ['avisos']
  );
  // Right empty.
  const gapRight = hole(rows, 'avisos');
  assert.deepEqual(
    setRowKind(gapRight, 'linha-3', 'single')[2].blocks.map((b) => b?.id),
    ['aventuras']
  );
  assertSound(single);
});

test('splitRow: a full pair becomes two single rows, left keeps the id', () => {
  const rows = base().rows;
  const next = splitRow(rows, 'linha-3');
  assert.equal(
    layout(next),
    's:guia s:mundo s:aventuras s:avisos p:personagens|eventos s:forum s:mapa'
  );
  assert.equal(next[2].id, 'linha-3');
  assert.notEqual(next[3].id, 'linha-3');
  assertSound(next, blockIds(rows));
  // A pair with an empty side just becomes single.
  const gap = hole(rows, 'avisos');
  assert.equal(splitRow(gap, 'linha-3').length, rows.length);
  assert.equal(splitRow(rows, 'linha-1'), rows, 'single: nothing to split');
});

test('swapSides swaps a pair, also with an empty slot', () => {
  const rows = base().rows;
  assert.equal(swapSides(rows, 'linha-3')[2].blocks[0]?.id, 'avisos');
  const gap = hole(rows, 'avisos');
  assert.deepEqual(
    swapSides(gap, 'linha-3')[2].blocks.map((b) => b?.id ?? null),
    [null, 'aventuras']
  );
  assert.equal(swapSides(rows, 'linha-1'), rows);
});

test('swapSlots: two rows, same row, refuses to empty a single row', () => {
  const rows = base().rows;
  const swapped = swapSlots(
    rows,
    { rowId: 'linha-1', side: 0 },
    { rowId: 'linha-5', side: 0 }
  );
  assert.equal(
    layout(swapped),
    's:forum s:mundo p:aventuras|avisos p:personagens|eventos s:guia s:mapa'
  );
  const inRow = swapSlots(
    rows,
    { rowId: 'linha-3', side: 0 },
    { rowId: 'linha-3', side: 1 }
  );
  assert.equal(inRow[2].blocks[0]?.id, 'avisos');
  const gap = hole(rows, 'avisos');
  // Moving a block into the empty slot of a pair leaves its single row empty.
  assert.equal(
    swapSlots(
      gap,
      { rowId: 'linha-1', side: 0 },
      { rowId: 'linha-3', side: 1 }
    ),
    gap
  );
  assert.equal(
    swapSlots(rows, { rowId: 'x', side: 0 }, { rowId: 'linha-1', side: 0 }),
    rows
  );
});

// ── removeBlock ───────────────────────────────────────────────────

test('removeBlock: a single block takes its row with it', () => {
  const rows = base().rows;
  const next = removeBlock(rows, 'mundo');
  assert.equal(
    layout(next),
    's:guia p:aventuras|avisos p:personagens|eventos s:forum s:mapa'
  );
  assert.equal(removeBlock(rows, 'nope'), rows);
});

test('removeBlock: the block left in a pair becomes a single row (same row id)', () => {
  const rows = base().rows;
  const right = removeBlock(rows, 'avisos');
  assert.equal(
    layout(right),
    's:guia s:mundo s:aventuras p:personagens|eventos s:forum s:mapa'
  );
  assert.equal(right[2].id, 'linha-3');
  assert.equal(
    layout(removeBlock(rows, 'aventuras')),
    's:guia s:mundo s:avisos p:personagens|eventos s:forum s:mapa'
  );
  assertSound(right);
});

test('removeBlock: a deliberate pair with an empty slot disappears with its block', () => {
  const rows = hole(base().rows, 'avisos');
  assert.equal(
    layout(removeBlock(rows, 'aventuras')),
    's:guia s:mundo p:personagens|eventos s:forum s:mapa'
  );
});

test('removeBlock: a removed pair block leaves no empty slot behind', () => {
  const rows = base().rows;
  for (const id of ['aventuras', 'avisos']) {
    const next = removeBlock(rows, id);
    assert.ok(next.every((r) => r.blocks.every((b) => b !== null)));
    assert.ok(next.every((r) => r.kind === 'single' || r.blocks.length === 2));
  }
});

test('removeBlock: the only block of the home leaves no rows (the validator refuses)', () => {
  const only = [
    { id: 'linha-1', kind: 'single', blocks: [block('mapa', 'map')] },
  ] as IPortalRow[];
  assert.deepEqual(removeBlock(only, 'mapa'), []);
});

// ── placeBlock ────────────────────────────────────────────────────

test('placeBlock: empty slot is taken; the origin row is compacted', () => {
  const rows = hole(base().rows, 'avisos');
  const next = placeBlock(
    rows,
    { blockId: 'forum' },
    { kind: 'slot', rowId: 'linha-3', side: 1 }
  );
  assert.equal(
    layout(next),
    's:guia s:mundo p:aventuras|forum p:personagens|eventos s:mapa'
  );
  assertSound(next);
});

test('placeBlock: occupied slot of a full pair swaps the two blocks', () => {
  const rows = base().rows;
  const next = placeBlock(
    rows,
    { blockId: 'guia' },
    { kind: 'slot', rowId: 'linha-4', side: 1 }
  );
  // guia (single) goes to the right slot of the pair; its row has no block
  // left... a swap keeps both rows: eventos takes the single row of guia.
  assert.equal(
    layout(next),
    's:eventos s:mundo p:aventuras|avisos p:personagens|guia s:forum s:mapa'
  );
  assertSound(next, blockIds(rows));
});

test('placeBlock: swap between the two blocks of the same pair', () => {
  const rows = base().rows;
  const next = placeBlock(
    rows,
    { blockId: 'aventuras' },
    { kind: 'slot', rowId: 'linha-3', side: 1 }
  );
  assert.equal(next[2].blocks[0]?.id, 'avisos');
  assert.equal(next[2].blocks[1]?.id, 'aventuras');
});

test('placeBlock: same slot is a no-op (same array)', () => {
  const rows = base().rows;
  assert.equal(
    placeBlock(
      rows,
      { blockId: 'avisos' },
      { kind: 'slot', rowId: 'linha-3', side: 1 }
    ),
    rows
  );
  assert.equal(
    placeBlock(
      rows,
      { blockId: 'guia' },
      { kind: 'block', blockId: 'guia', side: 1 }
    ),
    rows
  );
  assert.equal(
    placeBlock(rows, { blockId: 'nope' }, { kind: 'gap', index: 0 }),
    rows
  );
});

test('placeBlock: inside a pair, moving to the empty slot of the same row', () => {
  const rows = hole(base().rows, 'avisos');
  const next = placeBlock(
    rows,
    { blockId: 'aventuras' },
    { kind: 'slot', rowId: 'linha-3', side: 1 }
  );
  assert.deepEqual(
    next[2].blocks.map((b) => b?.id ?? null),
    [null, 'aventuras']
  );
});

test('placeBlock: gap creates a single row; a loose block keeps its row id', () => {
  const rows = base().rows;
  const up = placeBlock(rows, { blockId: 'mapa' }, { kind: 'gap', index: 1 });
  assert.equal(
    layout(up),
    's:guia s:mapa s:mundo p:aventuras|avisos p:personagens|eventos s:forum'
  );
  assert.equal(up[1].id, 'linha-6');
  const down = placeBlock(rows, { blockId: 'guia' }, { kind: 'gap', index: 6 });
  assert.equal(down[5].blocks[0]?.id, 'guia');
  assert.equal(down[5].id, 'linha-1');
  // The gaps right above and right below its own row change nothing.
  assert.equal(
    layout(placeBlock(rows, { blockId: 'mundo' }, { kind: 'gap', index: 1 })),
    BASE_LAYOUT
  );
  assert.equal(
    layout(placeBlock(rows, { blockId: 'mundo' }, { kind: 'gap', index: 2 })),
    BASE_LAYOUT
  );
});

test('placeBlock: a block taken out of a pair into a gap becomes a single row', () => {
  const rows = base().rows;
  const next = placeBlock(
    rows,
    { blockId: 'avisos' },
    { kind: 'gap', index: 0 }
  );
  assert.equal(
    layout(next),
    's:avisos s:guia s:mundo s:aventuras p:personagens|eventos s:forum s:mapa'
  );
  assert.ok(!rows.some((r) => r.id === next[0].id));
  assertSound(next, blockIds(rows));
});

test('placeBlock: onto a LOOSE block creates a pair (side by the target half)', () => {
  const rows = base().rows;
  const right = placeBlock(
    rows,
    { blockId: 'mapa' },
    { kind: 'block', blockId: 'forum', side: 1 }
  );
  assert.equal(
    layout(right),
    's:guia s:mundo p:aventuras|avisos p:personagens|eventos p:forum|mapa'
  );
  const left = placeBlock(
    rows,
    { blockId: 'mapa' },
    { kind: 'block', blockId: 'forum', side: 0 }
  );
  assert.equal(
    layout(left),
    's:guia s:mundo p:aventuras|avisos p:personagens|eventos p:mapa|forum'
  );
  // The row of the target survives (its id); the source row is gone.
  assert.equal(right[4].id, 'linha-5');
  assert.ok(!right.some((r) => r.id === 'linha-6'));
  assertSound(right, blockIds(rows));
});

test('placeBlock: a block from a pair dropped on a loose block', () => {
  const rows = base().rows;
  const next = placeBlock(
    rows,
    { blockId: 'avisos' },
    { kind: 'block', blockId: 'guia', side: 1 }
  );
  assert.equal(
    layout(next),
    'p:guia|avisos s:mundo s:aventuras p:personagens|eventos s:forum s:mapa'
  );
  assertSound(next, blockIds(rows));
});

test('placeBlock: onto a block that is in a pair behaves as that slot (swap)', () => {
  const rows = base().rows;
  const next = placeBlock(
    rows,
    { blockId: 'mapa' },
    { kind: 'block', blockId: 'eventos', side: 1 }
  );
  assert.equal(
    layout(next),
    's:guia s:mundo p:aventuras|avisos p:personagens|mapa s:forum s:eventos'
  );
  assertSound(next, blockIds(rows));
});

test('placeBlock: a new block into an empty slot, a gap, or onto a loose block', () => {
  const rows = hole(base().rows, 'avisos');
  const fresh = block('noticias');
  const slot = placeBlock(
    rows,
    { block: fresh },
    { kind: 'slot', rowId: 'linha-3', side: 1 }
  );
  assert.equal(slot[2].blocks[1]?.id, 'noticias');
  const gap = placeBlock(rows, { block: fresh }, { kind: 'gap', index: 0 });
  assert.equal(gap[0].blocks[0]?.id, 'noticias');
  assert.equal(gap.length, rows.length + 1);
  const pair = placeBlock(
    rows,
    { block: fresh },
    { kind: 'block', blockId: 'mapa', side: 0 }
  );
  assert.deepEqual(
    pair[pair.length - 1].blocks.map((b) => b?.id),
    ['noticias', 'mapa']
  );
  assertSound(slot);
  assertSound(gap);
  assertSound(pair);
  // An id already on the home is refused.
  assert.equal(
    placeBlock(rows, { block: block('guia') }, { kind: 'gap', index: 0 }),
    rows
  );
});

test('placeBlock: a new block over an occupied pair slot only if the other is free', () => {
  const rows = base().rows;
  assert.equal(
    placeBlock(
      rows,
      { block: block('noticias') },
      { kind: 'slot', rowId: 'linha-3', side: 0 }
    ),
    rows,
    'full pair: refuses'
  );
  const gap = hole(rows, 'avisos');
  const next = placeBlock(
    gap,
    { block: block('noticias') },
    { kind: 'slot', rowId: 'linha-3', side: 0 }
  );
  assert.deepEqual(
    next[2].blocks.map((b) => b?.id),
    ['noticias', 'aventuras']
  );
});

test('placeBlock: gap `pair` creates a pair with an empty right slot', () => {
  const rows = base().rows;
  const next = placeBlock(
    rows,
    { block: block('noticias') },
    { kind: 'gap', index: 1, pair: true }
  );
  assert.deepEqual(
    next[1].blocks.map((b) => b?.id ?? null),
    ['noticias', null]
  );
  assert.equal(next[1].kind, 'pair');
});

test('placeBlock: a lone pair block dropped into a gap becomes a single row', () => {
  const rows = hole(base().rows, 'avisos');
  const next = placeBlock(
    rows,
    { blockId: 'aventuras' },
    { kind: 'gap', index: 0 }
  );
  assert.equal(
    layout(next),
    's:aventuras s:guia s:mundo p:personagens|eventos s:forum s:mapa'
  );
  assert.equal(next[0].id, 'linha-3', 'the row keeps its id');
});

test('placeBlock: result of any move never loses or duplicates a block', () => {
  const rows = base().rows;
  const ids = blockIds(rows);
  for (const id of ids) {
    const targets = [
      ...rows.flatMap((r, i) => [
        { kind: 'gap', index: i } as const,
        ...r.blocks.map((_, side) => ({
          kind: 'slot' as const,
          rowId: r.id,
          side: side as 0 | 1,
        })),
        ...r.blocks.flatMap((b) =>
          b
            ? ([0, 1] as const).map((side) => ({
                kind: 'block' as const,
                blockId: b.id,
                side,
              }))
            : []
        ),
      ]),
      { kind: 'gap', index: rows.length } as const,
    ];
    for (const target of targets) {
      const next = placeBlock(rows, { blockId: id }, target);
      assertSound(next, ids);
    }
  }
});

test('nudgeBlock: a loose block moves its row; a pair block leaves the pair', () => {
  const rows = base().rows;
  assert.equal(
    layout(nudgeBlock(rows, 'mundo', -1)),
    's:mundo s:guia p:aventuras|avisos p:personagens|eventos s:forum s:mapa'
  );
  assert.equal(nudgeBlock(rows, 'guia', -1), rows, 'already first');
  const up = nudgeBlock(rows, 'avisos', -1);
  assert.equal(up[2].blocks[0]?.id, 'avisos');
  assert.equal(up[2].kind, 'single');
  assert.equal(up[3].kind, 'single');
  assert.deepEqual(
    up[3].blocks.map((b) => b?.id),
    ['aventuras']
  );
  const down = nudgeBlock(rows, 'aventuras', 1);
  assert.equal(
    layout(down),
    's:guia s:mundo s:avisos s:aventuras p:personagens|eventos s:forum s:mapa'
  );
  assertSound(up, blockIds(rows));
  assertSound(down, blockIds(rows));
});

test('compactRows drops rows without blocks', () => {
  const rows = [
    { id: 'a', kind: 'pair', blocks: [null, null] },
    { id: 'b', kind: 'single', blocks: [block('x')] },
  ] as IPortalRow[];
  assert.deepEqual(
    compactRows(rows).map((r) => r.id),
    ['b']
  );
});

test('locate / blockById', () => {
  const rows = base().rows;
  assert.deepEqual(locate(rows, 'avisos'), { row: 2, side: 1 });
  assert.equal(locate(rows, 'nope'), null);
  assert.equal(blockById(rows, 'mapa')?.type, 'map');
});

// ── Blank blocks and ids ──────────────────────────────────────────

test('makeBlank: one empty item, default titles, manual source', () => {
  for (const type of Object.keys(PORTAL_BLOCK_DEFS) as PortalBlockType[]) {
    const id = PORTAL_BLOCK_DEFS[type].idPrefix;
    const blank = makeBlank(type, id);
    assert.equal(blank.id, id);
    assert.equal(blank.type, type);
    assert.match(id, PORTAL_BLOCK_ID);
    if (blank.type === 'map') {
      assert.deepEqual(blank.items, ['']);
      assert.ok(!('source' in blank));
      assert.ok(blank.title);
      continue;
    }
    if (blank.type === 'online') {
      assert.equal(blank.id, 'online');
      assert.equal(blank.heading.title, 'Quem está no fórum');
      assert.deepEqual(blank.show, {
        now: true,
        last24h: true,
        record: true,
        totals: true,
      });
      assert.equal(blank.limit, 20);
      assert.ok(!('snapshot' in blank));
      continue;
    }
    if (blank.type === 'spotlight') {
      assert.equal(blank.id, 'mesa');
      assert.equal(blank.items.length, 0);
      assert.ok(blank.plot.title && blank.plot.text);
      continue;
    }
    assert.deepEqual(blank.source, { mode: 'manual' });
    assert.equal(blank.items.length, 1);
    assert.match(blank.items[0].id, /^[a-z0-9-]{1,64}$/);
    if ('heading' in blank) assert.ok(blank.heading.title, type);
    else assert.ok(blank.title && blank.label, type);
  }
});

test('a blank block of each type validates, apart from its empty texts', () => {
  const content = base();
  content.rows = addRow(content.rows, 'single', 0, [block('noticias')]);
  const result = validatePortalContent(content);
  assert.equal(result.ok, false);
  if (result.ok) return;
  // Only the blank item's own fields are wrong; the block itself is accepted.
  for (const error of result.errors) {
    assert.match(error.path, /^rows\[0\]\.blocks\[0\]\.items\[0\]/, error.path);
  }
});

test('nextBlockId: spotlight uses the mesa prefix; cloneBlock marks plot.title', () => {
  assert.equal(nextBlockId('spotlight', []), 'mesa');
  assert.equal(nextBlockId('spotlight', ['mesa']), 'mesa-2');
  const original = makeBlank('spotlight', 'mesa');
  if (original.type !== 'spotlight') throw new Error('type');
  original.items.push({ id: 'slide-a1', image: '', alt: '', href: null });
  const copy = cloneBlock(original, ['mesa']);
  if (copy.type !== 'spotlight') throw new Error('type');
  assert.equal(copy.id, 'mesa-2');
  assert.notEqual(copy.items[0].id, 'slide-a1');
  assert.ok(copy.plot.title.startsWith(original.plot.title));
  assert.notEqual(copy.plot.title, original.plot.title);
});

test('nextBlockId: base id, then the first free number', () => {
  assert.equal(nextBlockId('quests', []), 'aventuras');
  assert.equal(nextBlockId('quests', ['aventuras']), 'aventuras-2');
  assert.equal(
    nextBlockId('quests', ['aventuras', 'aventuras-3']),
    'aventuras-2'
  );
  assert.equal(
    nextBlockId('quests', ['aventuras', 'aventuras-2', 'aventuras-3']),
    'aventuras-4'
  );
  assert.equal(nextBlockId('news', ['avisos']), 'noticias');
  assert.equal(nextBlockId('map', ['mapa']), 'mapa-2');
  assert.match(nextBlockId('topics', ['postagens']), PORTAL_BLOCK_ID);
});

test('takenIds counts blocks and dialog keys; a new id avoids both', () => {
  const content = base();
  const taken = takenIds(content);
  assert.ok(taken.includes('guia'));
  assert.ok(taken.includes('sistema'));
  const withDialog = {
    ...content.sections,
    'noticias-2': content.sections.sistema,
  };
  const id = nextBlockId('news', [...taken, ...Object.keys(withDialog)]);
  assert.equal(id, 'noticias');
  assert.equal(nextBlockId('news', [...taken, 'noticias']), 'noticias-2');
});

// ── Links to a block ──────────────────────────────────────────────

test('countLinksTo: nav, dialogs, socials and the actions of other blocks', () => {
  const content = base();
  content.socials[0].href = '#forum';
  // nav-comece-aqui and the "Ler o guia" button of the Sistema dialog.
  assert.equal(countLinksTo(content, 'guia'), 2);
  assert.equal(countLinksTo(content, 'mundo'), 3); // nav, dialog, map button
  assert.equal(countLinksTo(content, 'forum'), 1); // a social network
  assert.equal(countLinksTo(content, 'mapa'), 0);
  assert.equal(countLinksTo(content, 'nope'), 0);
  const paths = findLinksTo(content, 'guia');
  assert.ok(paths.includes('nav.1.href'), paths.join());
  assert.ok(paths.includes('sections.sistema.action.href'), paths.join());
});

test('findLinksToRow: links from outside the row, each once, none inside', () => {
  const content = base();
  const pair = content.rows.find((r) =>
    r.blocks.some((b) => b?.id === 'avisos')
  );
  assert.ok(pair);
  const paths = findLinksToRow(content, pair.id);
  assert.equal(new Set(paths).size, paths.length);
  const own = `rows.${content.rows.indexOf(pair)}.blocks.`;
  assert.ok(paths.every((p) => !p.startsWith(own)));
  const sum = pair.blocks.reduce(
    (n, b) => n + (b ? countLinksTo(content, b.id) : 0),
    0
  );
  assert.ok(paths.length <= sum);
  assert.deepEqual(findLinksToRow(content, 'nope'), []);
  const guia = content.rows.find((r) => r.blocks[0]?.id === 'guia');
  assert.ok(guia);
  assert.equal(findLinksToRow(content, guia.id).length, 2);
});

test('countLinksTo sees the hero, footer, step and map buttons too', () => {
  const content = base();
  const steps = content.rows[0].blocks[0];
  assert.ok(steps && steps.type === 'steps');
  steps.items[0].action.href = '#mapa';
  const map = content.rows[5].blocks[0];
  assert.ok(map && map.type === 'map');
  map.action.href = '#eventos';
  content.socials[0].href = '#mapa';
  assert.equal(countLinksTo(content, 'mapa'), 2);
  // nav, Guildas dialog, a step button and now the map button
  assert.equal(countLinksTo(content, 'eventos'), 4);
});

test('links inside the block itself do not count (they leave with it)', () => {
  const content = base();
  const map = content.rows[5].blocks[0];
  assert.ok(map && map.type === 'map');
  map.action.href = '#mapa';
  assert.equal(countLinksTo(content, 'mapa'), 0);
});

// ── "Mover para…" ─────────────────────────────────────────────────

test('listDestinations: readable labels, no no-op places', () => {
  const content = base();
  const labels = listDestinations(content, 'guia').map((d) => d.label);
  assert.ok(labels.includes('Linha 3 · esquerda (troca com Aventuras)'));
  assert.ok(labels.includes('Linha 3 · direita (troca com Notícias)'));
  assert.ok(labels.includes('Junto de Regiões (cria dupla)'));
  assert.ok(labels.includes('Nova linha única abaixo da linha 6'));
  assert.ok(labels.includes('Nova linha única acima da linha 3'));
  // Its own row and the gaps next to it change nothing.
  assert.ok(!labels.includes('Nova linha única acima da linha 1'));
  assert.ok(!labels.includes('Nova linha única acima da linha 2'));
  assert.ok(!labels.some((l) => l.includes('Junto de Guia')));
});

test('listDestinations: empty slots say "(vazio)"; a pair block is not its own destination', () => {
  const content = base();
  content.rows = hole(content.rows, 'avisos');
  const labels = listDestinations(content, 'forum').map((d) => d.label);
  assert.ok(labels.includes('Linha 3 · direita (vazio)'), labels.join(' | '));
  const own = listDestinations(content, 'aventuras').map((d) => d.label);
  assert.ok(!own.includes('Linha 3 · esquerda (troca com Aventuras)'));
  // Inside its own pair, the empty slot is a valid move.
  assert.ok(own.includes('Linha 3 · direita (vazio)'));
});

test('listDestinations: names carry an ordinal when the type repeats', () => {
  const content = base();
  content.rows = placeBlock(
    content.rows,
    { block: block('noticias-2') },
    { kind: 'gap', index: 0 }
  );
  const labels = listDestinations(content, 'mapa').map((d) => d.label);
  assert.ok(
    labels.includes('Junto de Notícias 1 (cria dupla)'),
    labels.join('|')
  );
  assert.ok(labels.includes('Linha 4 · direita (troca com Notícias 2)'));
});

test('every destination of every block applies cleanly', () => {
  const content = base();
  const ids = blockIds(content.rows);
  for (const id of ids) {
    for (const dest of listDestinations(content, id)) {
      const next = placeBlock(content.rows, { blockId: id }, dest.target);
      assertSound(next, ids);
      assert.notEqual(next, content.rows, `${id} -> ${dest.label} is a no-op`);
    }
  }
});

test('the home stays valid after a sequence of moves (validator agrees)', () => {
  let rows = base().rows;
  rows = placeBlock(
    rows,
    { blockId: 'mapa' },
    { kind: 'block', blockId: 'forum', side: 1 }
  );
  rows = placeBlock(rows, { blockId: 'guia' }, { kind: 'gap', index: 4 });
  rows = splitRow(rows, 'linha-3');
  rows = removeBlock(rows, 'mundo');
  const content = { ...base(), rows };
  const result = validatePortalContent(content);
  // Links to removed blocks are the only error left.
  assert.equal(result.ok, false);
  if (result.ok) return;
  for (const error of result.errors) {
    assert.match(error.message, /destino não existe mais/, error.path);
  }
});

// ── remapPaths ────────────────────────────────────────────────────

test('remapPaths follows the block id after a move', () => {
  const before = base().rows;
  const after = placeBlock(
    before,
    { blockId: 'mapa' },
    { kind: 'gap', index: 0 }
  );
  assert.deepEqual(
    remapPaths(
      [
        'rows.5.blocks.0.title',
        'rows.5.blocks.0',
        'rows.2.blocks.1.items.0.copy',
        'nav.0.label',
        'logo',
      ],
      before,
      after
    ).sort(),
    [
      'logo',
      'nav.0.label',
      'rows.0.blocks.0',
      'rows.0.blocks.0.title',
      'rows.3.blocks.1.items.0.copy',
    ]
  );
});

test('remapPaths: swap, removed block, empty slot, rows by row id', () => {
  const before = base().rows;
  const swapped = swapSides(before, 'linha-3');
  assert.deepEqual(
    remapPaths(
      ['rows.2.blocks.0.title', 'rows.2.blocks.1.title'],
      before,
      swapped
    ),
    ['rows.2.blocks.1.title', 'rows.2.blocks.0.title']
  );
  const removed = removeBlock(before, 'mundo');
  assert.deepEqual(
    remapPaths(
      ['rows.1.blocks.0.title', 'rows.2.blocks.0.title'],
      before,
      removed
    ),
    ['rows.1.blocks.0.title']
  );
  const gap = removeBlock(before, 'avisos');
  assert.deepEqual(remapPaths(['rows.2.blocks.1'], before, gap), []);
  // A path with no block (the row, its kind) follows the row id.
  const moved = moveRow(before, 'linha-6', 0);
  assert.deepEqual(remapPaths(['rows.5.kind'], before, moved), ['rows.0.kind']);
  assert.deepEqual(remapPaths(['rows.9.blocks.0.title'], before, moved), []);
});

test('remapPaths accepts a Set and does not repeat paths', () => {
  const rows = base().rows;
  assert.deepEqual(
    remapPaths(new Set(['rows.0.blocks.0.title', 'logo']), rows, rows),
    ['rows.0.blocks.0.title', 'logo']
  );
});

// ── Undo ──────────────────────────────────────────────────────────

test('restoreSnapshot brings the rows back with the text typed meanwhile', () => {
  const snapshot = base().rows;
  let current = removeBlock(snapshot, 'avisos');
  current = current.map((row) =>
    row.id === 'linha-3'
      ? {
          ...row,
          blocks: row.blocks.map((b) =>
            b?.type === 'quests'
              ? { ...b, heading: { ...b.heading, title: 'Novo' } }
              : b
          ),
        }
      : row
  );
  const back = restoreSnapshot(snapshot, current);
  assert.equal(layout(back), BASE_LAYOUT);
  const quests = back[2].blocks[0];
  assert.ok(quests && quests.type === 'quests');
  assert.equal(quests.heading.title, 'Novo');
  assert.equal(back[2].blocks[1]?.id, 'avisos');
});

test('restoreSnapshot keeps a block created after the removal', () => {
  const snapshot = base().rows;
  const removed = removeBlock(snapshot, 'avisos');
  const fresh = makeBlank('map', 'mapa-novo');
  const current = placeBlock(
    removed,
    { block: fresh },
    { kind: 'gap', index: removed.length }
  );
  const back = restoreSnapshot(snapshot, current);
  assert.equal(blockById(back, 'avisos')?.id, 'avisos');
  assert.equal(blockById(back, 'mapa-novo')?.id, 'mapa-novo');
  assert.equal(back.length, snapshot.length + 1);
});

if (failed > 0) {
  console.error(`${failed} test(s) failed`);
  process.exit(1);
}
console.log('portalRows: all ok');
