// Pure, immutable operations on the rows of the home (`content.rows`), used by
// the editor. A row is `single` (1 block) or `pair` (2 blocks side by side). An
// empty slot (`null`) exists only in the editor state: the strict validator
// refuses it, and the public page never sees it.
//
// Every function returns the SAME array when there is nothing to do, so callers
// can compare references.

import type {
  IPortalBlock,
  IPortalContent,
  IPortalRow,
  PortalBlockType,
} from '@/db/portal/portal';
import { PORTAL_RESERVED_IDS, PORTAL_TEXT } from '@/lib/portalLimits';
import { newItemId } from './listOps';
import { PORTAL_BLOCK_DEFS, blockNames, listBlocks } from './sections';

export type Side = 0 | 1;
export type RowKind = IPortalRow['kind'];

export interface ISlot {
  rowId: string;
  side: Side;
}

/** A block already on the home, or a new one (see `makeBlank`). */
export type PlaceSource = { blockId: string } | { block: IPortalBlock };

/**
 * Where a block goes:
 * - `slot`: a slot of a row (empty: it takes it; taken: swaps with it);
 * - `gap`: between rows, as a new single row (`pair`: a pair with an empty
 *   right slot); `index` is the position among the current rows (0..length);
 * - `block`: onto another block. A loose block (single row) becomes a pair with
 *   the dropped one on `side`; a block already in a pair is a slot target.
 */
export type PlaceTarget =
  | { kind: 'slot'; rowId: string; side: Side }
  | { kind: 'gap'; index: number; pair?: boolean }
  | { kind: 'block'; blockId: string; side: Side };

// ── Ids ───────────────────────────────────────────────────────────

const RANDOM_ID = 8;
const randomPart = () =>
  Math.random()
    .toString(36)
    .slice(2, 2 + RANDOM_ID)
    .padEnd(RANDOM_ID, '0');

/** `linha-<random8>`, not among `taken`. */
export function nextRowId(taken: Iterable<string> = []): string {
  const used = new Set(taken);
  let id = '';
  do id = `linha-${randomPart()}`;
  while (used.has(id));
  return id;
}

/**
 * Id of a new block: the base of the type (`aventuras`) if free, otherwise the
 * first free number from 2 (`aventuras-2`). `taken` is every id the block must
 * not collide with (blocks, dialog keys); the reserved ones are added here.
 */
export function nextBlockId(
  type: PortalBlockType,
  taken: Iterable<string>
): string {
  const used = new Set<string>([...taken, ...PORTAL_RESERVED_IDS]);
  const base = PORTAL_BLOCK_DEFS[type].idPrefix;
  if (!used.has(base)) return base;
  let n = 2;
  while (used.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/** Everything a new block id (or a dialog key) must avoid in `content`. */
export const takenIds = (content: IPortalContent): string[] => [
  ...listBlocks(content).map(({ block }) => block.id),
  ...Object.keys(content.sections),
];

/** The ids of every row (blocks included), for `nextRowId`. */
export const rowIds = (rows: readonly IPortalRow[]): string[] =>
  rows.map((row) => row.id);

/** A new block of `type` with one empty item and the default titles. */
export function makeBlank(type: PortalBlockType, id: string): IPortalBlock {
  return { id, type, ...PORTAL_BLOCK_DEFS[type].blank() } as IPortalBlock;
}

const COPY_SUFFIX = ' (cópia)';

/**
 * A copy of `block` to sit below it: a new block id, new item ids (they are
 * unique in the whole content) and the title marked as a copy.
 */
export function cloneBlock(
  block: IPortalBlock,
  taken: Iterable<string>
): IPortalBlock {
  const copy = structuredClone(block);
  copy.id = nextBlockId(block.type, taken);
  const mark = (title: string) =>
    title.length + COPY_SUFFIX.length > PORTAL_TEXT.title
      ? title.slice(0, PORTAL_TEXT.title - COPY_SUFFIX.length) + COPY_SUFFIX
      : title + COPY_SUFFIX;
  if (copy.type === 'spotlight') copy.plot.title = mark(copy.plot.title);
  else if ('heading' in copy) copy.heading.title = mark(copy.heading.title);
  else copy.title = mark(copy.title);
  if (copy.type !== 'map' && copy.type !== 'online') {
    for (const item of copy.items) {
      item.id = newItemId(item.id.replace(/-[^-]*$/, '') || 'item');
    }
  }
  return copy;
}

// ── Reading ───────────────────────────────────────────────────────

export interface ILocation {
  /** Index of the row. */
  row: number;
  side: Side;
}

export function locate(
  rows: readonly IPortalRow[],
  blockId: string
): ILocation | null {
  for (let row = 0; row < rows.length; row += 1) {
    const side = rows[row].blocks.findIndex((b) => b?.id === blockId);
    if (side >= 0) return { row, side: side as Side };
  }
  return null;
}

export const blockById = (
  rows: readonly IPortalRow[],
  blockId: string
): IPortalBlock | null => {
  const at = locate(rows, blockId);
  return at ? (rows[at.row].blocks[at.side] ?? null) : null;
};

const filled = (row: IPortalRow) => row.blocks.filter((b) => b !== null);

const withRow = (
  rows: readonly IPortalRow[],
  index: number,
  row: IPortalRow
): IPortalRow[] => rows.map((r, i) => (i === index ? row : r));

const withBlocks = (
  row: IPortalRow,
  blocks: (IPortalBlock | null)[]
): IPortalRow => ({ ...row, blocks });

/** Rows with no block at all (a row emptied by an operation) disappear. */
export const compactRows = (rows: readonly IPortalRow[]): IPortalRow[] =>
  rows.filter((row) => filled(row).length > 0);

// ── Rows ──────────────────────────────────────────────────────────

/** A new row at `at` (default: the end). Its slots start empty. */
export function addRow(
  rows: readonly IPortalRow[],
  kind: RowKind,
  at: number = rows.length,
  blocks?: (IPortalBlock | null)[]
): IPortalRow[] {
  const index = Math.max(0, Math.min(at, rows.length));
  const row: IPortalRow = {
    id: nextRowId(rowIds(rows)),
    kind,
    blocks: blocks ?? (kind === 'pair' ? [null, null] : [null]),
  };
  return [...rows.slice(0, index), row, ...rows.slice(index)];
}

export const removeRow = (
  rows: readonly IPortalRow[],
  id: string
): IPortalRow[] =>
  rows.some((row) => row.id === id)
    ? rows.filter((row) => row.id !== id)
    : (rows as IPortalRow[]);

/** Moves a row so that it ends up at index `to` of the resulting list. */
export function moveRow(
  rows: readonly IPortalRow[],
  id: string,
  to: number
): IPortalRow[] {
  const from = rows.findIndex((row) => row.id === id);
  if (from < 0) return rows as IPortalRow[];
  const target = Math.max(0, Math.min(to, rows.length - 1));
  if (target === from) return rows as IPortalRow[];
  const copy = [...rows];
  const [row] = copy.splice(from, 1);
  copy.splice(target, 0, row);
  return copy;
}

/** Whether a row can become single without losing a block. */
export const canMakeSingle = (row: IPortalRow): boolean =>
  row.kind === 'single' || filled(row).length <= 1;

/**
 * single -> pair adds an empty slot on the right. pair -> single only when a
 * side is empty (the block that remains is kept); with two blocks it refuses
 * (see `splitRow`).
 */
export function setRowKind(
  rows: readonly IPortalRow[],
  id: string,
  kind: RowKind
): IPortalRow[] {
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return rows as IPortalRow[];
  const row = rows[index];
  if (row.kind === kind) return rows as IPortalRow[];
  if (kind === 'pair') {
    return withRow(rows, index, {
      ...row,
      kind,
      blocks: [row.blocks[0] ?? null, null],
    });
  }
  if (!canMakeSingle(row)) return rows as IPortalRow[];
  const [kept = null] = filled(row);
  return withRow(rows, index, { ...row, kind, blocks: [kept] });
}

/** A full pair becomes two single rows (the left keeps the id). */
export function splitRow(
  rows: readonly IPortalRow[],
  id: string
): IPortalRow[] {
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0) return rows as IPortalRow[];
  const row = rows[index];
  if (row.kind !== 'pair') return rows as IPortalRow[];
  if (canMakeSingle(row)) return setRowKind(rows, id, 'single');
  const second: IPortalRow = {
    id: nextRowId(rowIds(rows)),
    kind: 'single',
    blocks: [row.blocks[1]],
  };
  return [
    ...rows.slice(0, index),
    { ...row, kind: 'single', blocks: [row.blocks[0]] },
    second,
    ...rows.slice(index + 1),
  ];
}

/** "Trocar lados": swaps the two slots of a pair. */
export function swapSides(
  rows: readonly IPortalRow[],
  id: string
): IPortalRow[] {
  const index = rows.findIndex((row) => row.id === id);
  if (index < 0 || rows[index].kind !== 'pair') return rows as IPortalRow[];
  const [a, b] = rows[index].blocks;
  return withRow(rows, index, withBlocks(rows[index], [b ?? null, a ?? null]));
}

/**
 * Swaps the contents of two slots (the same row or two rows). Refuses (returns
 * the same rows) when it would leave an empty slot in a single row.
 */
export function swapSlots(
  rows: readonly IPortalRow[],
  a: ISlot,
  b: ISlot
): IPortalRow[] {
  const ia = rows.findIndex((row) => row.id === a.rowId);
  const ib = rows.findIndex((row) => row.id === b.rowId);
  if (ia < 0 || ib < 0) return rows as IPortalRow[];
  const slotA = rows[ia].blocks[a.side];
  const slotB = rows[ib].blocks[b.side];
  if (slotA === undefined || slotB === undefined) return rows as IPortalRow[];
  if (ia === ib && a.side === b.side) return rows as IPortalRow[];
  if (
    (rows[ia].kind === 'single' && slotB === null) ||
    (rows[ib].kind === 'single' && slotA === null)
  ) {
    return rows as IPortalRow[];
  }
  const next = rows.map((row) => ({ ...row, blocks: [...row.blocks] }));
  next[ia].blocks[a.side] = slotB;
  next[ib].blocks[b.side] = slotA;
  return next;
}

// ── Blocks ────────────────────────────────────────────────────────

/**
 * Takes a block off the home. A pair that keeps one block turns into a single
 * row with it (the row id survives); a row left with no blocks (and a single
 * row) disappears. An empty slot in a pair exists only when the user makes it.
 */
export function removeBlock(
  rows: readonly IPortalRow[],
  blockId: string
): IPortalRow[] {
  const at = locate(rows, blockId);
  if (!at) return rows as IPortalRow[];
  const row = rows[at.row];
  const blocks = row.blocks.map((b, side) => (side === at.side ? null : b));
  const left = blocks.filter((b) => b !== null);
  if (row.kind === 'single' || left.length === 0) {
    return rows.filter((_, i) => i !== at.row);
  }
  return withRow(rows, at.row, { ...row, kind: 'single', blocks: [left[0]] });
}

const sameRef = (a: IPortalBlock | null | undefined, b: IPortalBlock) =>
  a?.id === b.id;

/**
 * Puts a block (one already on the home, or a new one) at `target`. See
 * `PlaceTarget` for the rules. Returns the same rows if the move is a no-op or
 * not possible.
 */
export function placeBlock(
  rows: readonly IPortalRow[],
  source: PlaceSource,
  target: PlaceTarget
): IPortalRow[] {
  const from = 'blockId' in source ? locate(rows, source.blockId) : null;
  const block =
    'block' in source
      ? source.block
      : from
        ? rows[from.row].blocks[from.side]
        : null;
  if (!block) return rows as IPortalRow[];
  // A new block must not repeat an id already on the home.
  if (!from && locate(rows, block.id)) return rows as IPortalRow[];

  const same = rows as IPortalRow[];
  // Take the block off its place (an emptied row goes away).
  const lift = (): IPortalRow[] =>
    from ? removeBlock(rows, block.id) : [...rows];

  if (target.kind === 'gap') {
    const index = Math.max(0, Math.min(target.index, rows.length));
    if (from) {
      const origin = rows[from.row];
      // A loose block only changes its row's place (the row id survives).
      if (origin.kind === 'single' || filled(origin).length === 1) {
        const single = origin.kind === 'single';
        if (!single && !target.pair) {
          // A lonely pair going to a gap becomes a single row there.
          const kept = setRowKind(rows, origin.id, 'single');
          return placeRowAt(kept, origin.id, index, from.row);
        }
        const shaped = target.pair ? setRowKind(rows, origin.id, 'pair') : rows;
        return placeRowAt(shaped, origin.id, index, from.row);
      }
    }
    const beforeId = rows[index]?.id ?? null;
    const lifted = lift();
    const at = beforeId ? lifted.findIndex((r) => r.id === beforeId) : -1;
    return addRow(
      lifted,
      target.pair ? 'pair' : 'single',
      at < 0 ? lifted.length : at,
      target.pair ? [block, null] : [block]
    );
  }

  // `block` target: a block already in a pair is that pair's slot.
  let slot: ISlot | null = null;
  if (target.kind === 'block') {
    if (target.blockId === block.id) return same;
    const at = locate(rows, target.blockId);
    if (!at) return same;
    const row = rows[at.row];
    if (row.kind === 'single') {
      const lifted = lift();
      const index = lifted.findIndex((r) => r.id === row.id);
      if (index < 0) return same;
      const loose = lifted[index].blocks[0];
      return withRow(lifted, index, {
        ...lifted[index],
        kind: 'pair',
        blocks: target.side === 0 ? [block, loose] : [loose, block],
      });
    }
    slot = { rowId: row.id, side: at.side };
  } else {
    slot = { rowId: target.rowId, side: target.side };
  }

  const targetIndex = rows.findIndex((r) => r.id === slot.rowId);
  if (targetIndex < 0) return same;
  const targetRow = rows[targetIndex];
  if (targetRow.kind === 'single') {
    // The slot of a single row is the loose block itself.
    const loose = targetRow.blocks[0];
    if (!loose) {
      const lifted = lift();
      const index = lifted.findIndex((r) => r.id === targetRow.id);
      return index < 0
        ? same
        : withRow(lifted, index, withBlocks(lifted[index], [block]));
    }
    return placeBlock(rows, source, {
      kind: 'block',
      blockId: loose.id,
      side: slot.side,
    });
  }

  const current = targetRow.blocks[slot.side];
  if (sameRef(current, block)) return same;
  if (current) {
    if (from) {
      // Occupied: the two blocks trade places.
      return swapSlots(
        rows,
        { rowId: rows[from.row].id, side: from.side },
        slot
      );
    }
    // A new block over an occupied slot: only if the other slot is free.
    const other = (1 - slot.side) as Side;
    if (targetRow.blocks[other] !== null) return same;
    return withRow(rows, targetIndex, {
      ...targetRow,
      blocks: slot.side === 0 ? [block, current] : [current, block],
    });
  }
  // Empty slot. Inside the same row it is a swap with the empty slot.
  if (from && rows[from.row].id === targetRow.id) {
    return swapSlots(rows, { rowId: targetRow.id, side: from.side }, slot);
  }
  const lifted = lift();
  const index = lifted.findIndex((r) => r.id === targetRow.id);
  if (index < 0) return same;
  const blocks = [...lifted[index].blocks];
  blocks[slot.side] = block;
  return withRow(lifted, index, withBlocks(lifted[index], blocks));
}

/**
 * The `to` of `moveRow` for dropping row `id` in gap `gap` (a position among
 * the current rows, 0..length): dropping below the row shifts it by one.
 */
export function gapToIndex(
  rows: readonly IPortalRow[],
  id: string,
  gap: number
): number {
  const from = rows.findIndex((row) => row.id === id);
  return from >= 0 && gap > from ? gap - 1 : gap;
}

/** Moves the row `id` to the gap `index` (relative to `rows`). */
function placeRowAt(
  rows: readonly IPortalRow[],
  id: string,
  gap: number,
  originIndex: number
): IPortalRow[] {
  const to = gap > originIndex ? gap - 1 : gap;
  return moveRow(rows, id, to);
}

/**
 * Alt+arrows: a block in a single row moves its row; a block in a pair leaves
 * the pair into a new single row above (-1) or below (+1) it. Never enters a
 * pair (that is dragging or "Mover para…").
 */
export function nudgeBlock(
  rows: readonly IPortalRow[],
  blockId: string,
  delta: -1 | 1
): IPortalRow[] {
  const at = locate(rows, blockId);
  if (!at) return rows as IPortalRow[];
  const row = rows[at.row];
  if (row.kind === 'single' || filled(row).length === 1) {
    return moveRow(rows, row.id, at.row + delta);
  }
  return placeBlock(
    rows,
    { blockId },
    { kind: 'gap', index: delta < 0 ? at.row : at.row + 1 }
  );
}

/**
 * Rebuilds the rows from a snapshot taken before a removal (Desfazer), keeping
 * the current version of every block that is still on the home (text typed in
 * the meantime survives) and never dropping a block that exists now but is not
 * in the snapshot (created after it): those go back as single rows after the
 * restored layout.
 */
export function restoreSnapshot(
  snapshot: readonly IPortalRow[],
  current: readonly IPortalRow[]
): IPortalRow[] {
  const now = new Map<string, IPortalBlock>();
  for (const row of current) {
    for (const block of row.blocks) if (block) now.set(block.id, block);
  }
  const restored = snapshot.map((row) => ({
    ...row,
    blocks: row.blocks.map((b) => (b ? (now.get(b.id) ?? b) : null)),
  }));
  const kept = new Set<string>();
  for (const row of restored) {
    for (const block of row.blocks) if (block) kept.add(block.id);
  }
  const taken = new Set(rowIds(restored));
  const extra: IPortalRow[] = [];
  for (const block of now.values()) {
    if (kept.has(block.id)) continue;
    const id = nextRowId(taken);
    taken.add(id);
    extra.push({ id, kind: 'single', blocks: [block] });
  }
  return [...restored, ...extra];
}

// ── Links to a block ──────────────────────────────────────────────

/**
 * Paths of every link that points to the anchor of `blockId` (`#id`): menu,
 * social networks, dialogs, map buttons, step buttons... Links inside the block
 * itself do not count (they go away with it).
 */
export function findLinksTo(
  content: IPortalContent,
  blockId: string
): string[] {
  const anchor = `#${blockId}`;
  const own = blockPathOf(content, blockId);
  const found: string[] = [];
  const walk = (node: unknown, path: string) => {
    if (own && (path === own || path.startsWith(`${own}.`))) return;
    if (typeof node === 'string') {
      if (path.endsWith('.href') && node === anchor) found.push(path);
      return;
    }
    if (node === null || typeof node !== 'object') return;
    for (const [key, value] of Object.entries(node)) {
      walk(value, path ? `${path}.${key}` : key);
    }
  };
  walk(content, '');
  return found;
}

export const countLinksTo = (
  content: IPortalContent,
  blockId: string
): number => findLinksTo(content, blockId).length;

/**
 * Paths of the links that point to any block of the row `rowId`, from outside
 * the row (links between its own blocks go away with it). Each path once.
 */
export function findLinksToRow(
  content: IPortalContent,
  rowId: string
): string[] {
  const index = content.rows.findIndex((row) => row.id === rowId);
  if (index < 0) return [];
  const prefix = `rows.${index}.blocks.`;
  const found = new Set<string>();
  for (const block of content.rows[index].blocks) {
    if (!block) continue;
    for (const path of findLinksTo(content, block.id)) {
      if (!path.startsWith(prefix)) found.add(path);
    }
  }
  return [...found];
}

/** `rows.N.blocks.M` of a block, or null. */
export function blockPathOf(
  content: IPortalContent,
  blockId: string
): string | null {
  const at = locate(content.rows, blockId);
  return at ? `rows.${at.row}.blocks.${at.side}` : null;
}

// ── "Mover para…" ─────────────────────────────────────────────────

export interface IDestination {
  label: string;
  target: PlaceTarget;
}

const SIDE_NAME = ['esquerda', 'direita'] as const;

/**
 * The places `blockId` can go, as readable options for "Mover para…". Places
 * that would change nothing are left out.
 */
export function listDestinations(
  content: IPortalContent,
  blockId: string
): IDestination[] {
  const { rows } = content;
  const names = blockNames(content);
  const at = locate(rows, blockId);
  const out: IDestination[] = [];
  const own = at ? rows[at.row] : null;
  const ownIsAlone =
    !!own && (own.kind === 'single' || filled(own).length === 1);

  rows.forEach((row, index) => {
    const n = index + 1;
    if (row.kind === 'pair') {
      row.blocks.forEach((b, side) => {
        if (b?.id === blockId) return;
        const where = `Linha ${n} · ${SIDE_NAME[side]}`;
        out.push({
          label: b
            ? `${where} (troca com ${names.get(b.id) ?? 'bloco'})`
            : `${where} (vazio)`,
          target: { kind: 'slot', rowId: row.id, side: side as Side },
        });
      });
    } else {
      const loose = row.blocks[0];
      if (loose && loose.id !== blockId) {
        out.push({
          label: `Junto de ${names.get(loose.id) ?? 'bloco'} (cria dupla)`,
          target: { kind: 'block', blockId: loose.id, side: 1 },
        });
      }
    }
  });

  const total = rows.length;
  const gapIsNoop = (gap: number) =>
    !!at && ownIsAlone && (gap === at.row || gap === at.row + 1);
  for (let gap = 0; gap <= total; gap += 1) {
    if (gapIsNoop(gap)) continue;
    // Above row N, except the last gap, which is "below the last row".
    const label =
      gap < total
        ? `Nova linha única acima da linha ${gap + 1}`
        : `Nova linha única abaixo da linha ${total}`;
    out.push({ label, target: { kind: 'gap', index: gap } });
  }
  return out;
}

// ── Remapping paths after a structural change ─────────────────────

const ROW_PATH = /^rows\.(\d+)(?:\.(.*))?$/;

/**
 * Remaps paths that go through `rows.i.blocks.j` after rows/blocks moved, by
 * block id (rows by row id). A path whose block (or row) is gone is dropped; an
 * empty slot has no identity, so it is dropped too. Other paths are kept.
 */
export function remapPaths(
  paths: Iterable<string>,
  before: readonly IPortalRow[],
  after: readonly IPortalRow[]
): string[] {
  const out = new Set<string>();
  for (const path of paths) {
    const match = ROW_PATH.exec(path);
    if (!match) {
      out.add(path);
      continue;
    }
    const rowIndex = Number(match[1]);
    const rest = match[2] ?? '';
    const row = before[rowIndex];
    if (!row) continue;
    const blockMatch = /^blocks\.(\d+)(?:\.(.*))?$/.exec(rest);
    if (blockMatch) {
      const block = row.blocks[Number(blockMatch[1])];
      if (!block) continue;
      const to = locate(after, block.id);
      if (!to) continue;
      out.add(
        `rows.${to.row}.blocks.${to.side}${blockMatch[2] ? `.${blockMatch[2]}` : ''}`
      );
      continue;
    }
    const newRow = after.findIndex((r) => r.id === row.id);
    if (newRow < 0) continue;
    out.add(`rows.${newRow}${rest ? `.${rest}` : ''}`);
  }
  return [...out];
}
