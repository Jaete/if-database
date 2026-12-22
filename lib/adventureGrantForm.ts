// Pure rules of the "Dar XP" and "Dar item" screens (no React, no fetch): the
// request body built from what the narrator filled in, the rows an existing
// entry brings back to the form, and the catalog search. Validation of the
// final body is `parseLedgerInput`, the same function the server runs.

import {
  ENTRY_ITEMS_MAX,
  GIL_GRANT_MAX,
  XP_MAX,
  parseLedgerInput,
} from './adventureLedger';
import type { ILedgerInput } from './adventureLedger';
import { receiptValue, lineValue } from './adventureFinish';
import type { IReceiptLine } from './adventureFinish';
import { formatXp } from './xp';

export const ITEM_ROWS_MAX = ENTRY_ITEMS_MAX;

export interface IGrantPerson {
  id: string;
  name: string;
  /** Level when the entry is registered (creature XP is frozen on it). */
  level: number;
}

export type GrantBuild =
  | { ok: true; value: ILedgerInput; dropped: string[] }
  | { ok: false; error: string; rowErrors: Record<string, string> };

const fail = (
  error: string,
  rowErrors: Record<string, string> = {}
): GrantBuild => ({ ok: false, error, rowErrors });

/** Whole number typed by the narrator ("1.250" counts); null when not one. */
const wholeNumber = (text: string): number | null => {
  const s = text.trim().replace(/\./g, '');
  return /^\d+$/.test(s) ? Number(s) : null;
};

/** One typed XP value: whole number from 1 to the cap. */
export function parseFreeXp(text: string): { n: number } | { err: string } {
  if (text.trim() === '') return { err: 'Informe o XP.' };
  const n = wholeNumber(text);
  if (n === null) return { err: 'Só inteiros positivos.' };
  if (n < 1) return { err: 'O XP vai de 1 em diante.' };
  if (n > XP_MAX) return { err: `O máximo é ${formatXp(XP_MAX)} XP.` };
  return { n };
}

/** "1.000 + 3 × 250": what each source gives one person (2+ sources). */
export function xpBreakdown(lines: IReceiptLine[], level: number): string {
  if (lines.length < 2) return '';
  return lines.map((l) => formatXp(lineValue(l, level))).join(' + ');
}

/** "1.600 a 1.900", or one number when they are equal. */
export const rangeLabel = (min: number, max: number) =>
  min === max ? formatXp(min) : `${formatXp(min)} a ${formatXp(max)}`;

/** The XP each marked person gets, or why a person cannot get it. */
export function xpValues(args: {
  mode: 'source' | 'free';
  people: IGrantPerson[];
  lines: IReceiptLine[];
  free: Record<string, string>;
}): { values: Record<string, number>; errors: Record<string, string> } {
  const values: Record<string, number> = {};
  const errors: Record<string, string> = {};
  for (const p of args.people) {
    if (args.mode === 'free') {
      const parsed = parseFreeXp(args.free[p.id] ?? '');
      if ('err' in parsed) errors[p.id] = parsed.err;
      else values[p.id] = parsed.n;
      continue;
    }
    const n = receiptValue(args.lines, p.level);
    if (n < 1) errors[p.id] = 'As fontes não dão XP neste nível.';
    else if (n > XP_MAX) errors[p.id] = `O máximo é ${formatXp(XP_MAX)} XP.`;
    else values[p.id] = n;
  }
  return { values, errors };
}

/** Body of an XP entry for the marked people (already validated). */
export function buildXpBody(args: {
  mode: 'source' | 'free';
  people: IGrantPerson[];
  lines: IReceiptLine[];
  free: Record<string, string>;
  reason: string;
  forumPostId?: number;
}): GrantBuild {
  if (args.people.length === 0) return fail('Marque ao menos um personagem.');
  if (args.mode === 'source' && args.lines.length === 0) {
    return fail('Toque numa fonte para somar o XP.');
  }
  const { values, errors } = xpValues(args);
  if (Object.keys(errors).length) {
    return fail('Corrija os valores marcados.', errors);
  }
  const parsed = parseLedgerInput({
    kind: 'xp',
    recipients: args.people.map((p) => ({ playerId: p.id, xp: values[p.id] })),
    reason: args.reason,
    ...(args.forumPostId ? { forumPostId: args.forumPostId } : {}),
  });
  if (!parsed.ok) return fail(parsed.error);
  return { ok: true, value: parsed.value, dropped: [] };
}

/** A line of the item matrix: one catalog item, a quantity per person. */
export interface IGrantItemRow {
  itemId: string;
  name: string;
  qty: Record<string, number>;
}

/** Typed gil of one person: '' counts as none. */
export function parseGil(text: string): { n: number } | { err: string } {
  if (text.trim() === '') return { n: 0 };
  const n = wholeNumber(text);
  if (n === null) return { err: 'Só inteiros positivos.' };
  if (n > GIL_GRANT_MAX) {
    return { err: `O máximo é ${formatXp(GIL_GRANT_MAX)} gil.` };
  }
  return { n };
}

/** What one marked person receives, from the matrix. */
export function lootOf(
  personId: string,
  rows: IGrantItemRow[],
  gil: Record<string, string>
) {
  const items = rows
    .filter((r) => (r.qty[personId] ?? 0) > 0)
    .map((r) => ({ itemId: r.itemId, name: r.name, qty: r.qty[personId] }));
  const g = parseGil(gil[personId] ?? '');
  return { items, gil: 'n' in g ? g.n : 0, gilError: 'err' in g ? g.err : '' };
}

/**
 * Body of an item entry. A marked person with no item and no gil is left out
 * (`dropped` lists them, so the screen can warn); the rest is validated.
 */
export function buildItemBody(args: {
  people: IGrantPerson[];
  rows: IGrantItemRow[];
  gil: Record<string, string>;
  reason: string;
  forumPostId?: number;
}): GrantBuild {
  if (args.people.length === 0) return fail('Marque ao menos um personagem.');
  const errors: Record<string, string> = {};
  const dropped: string[] = [];
  const recipients: {
    playerId: string;
    gil?: number;
    items?: { itemId: string; name: string; qty: number }[];
  }[] = [];
  for (const p of args.people) {
    const loot = lootOf(p.id, args.rows, args.gil);
    if (loot.gilError) {
      errors[p.id] = loot.gilError;
      continue;
    }
    if (!loot.items.length && loot.gil === 0) {
      dropped.push(p.id);
      continue;
    }
    recipients.push({
      playerId: p.id,
      ...(loot.items.length ? { items: loot.items } : {}),
      ...(loot.gil > 0 ? { gil: loot.gil } : {}),
    });
  }
  if (Object.keys(errors).length) {
    return fail('Corrija os valores marcados.', errors);
  }
  if (recipients.length === 0) {
    return fail(
      'Ninguém recebe item nem gil. Adicione algo antes de registrar.'
    );
  }
  const parsed = parseLedgerInput({
    kind: 'item',
    recipients,
    reason: args.reason,
    ...(args.forumPostId ? { forumPostId: args.forumPostId } : {}),
  });
  if (!parsed.ok) return fail(parsed.error);
  return { ok: true, value: parsed.value, dropped };
}

interface IEntryLike {
  recipients: {
    playerId: string;
    xp?: number;
    gil?: number;
    items?: { itemId: string; name: string; qty: number }[];
  }[];
}

/** The matrix, gil and marked people an existing item entry brings back. */
export function itemFormFromEntry(entry: IEntryLike) {
  const rows = new Map<string, IGrantItemRow>();
  const gil: Record<string, string> = {};
  for (const r of entry.recipients) {
    if (r.gil) gil[r.playerId] = String(r.gil);
    for (const it of r.items ?? []) {
      const row = rows.get(it.itemId) ?? {
        itemId: it.itemId,
        name: it.name,
        qty: {},
      };
      row.qty[r.playerId] = it.qty;
      rows.set(it.itemId, row);
    }
  }
  return {
    selected: entry.recipients.map((r) => r.playerId),
    rows: [...rows.values()],
    gil,
  };
}

/** The XP of each person in an existing XP entry. */
export const xpFromEntry = (entry: IEntryLike): Record<string, number> =>
  Object.fromEntries(
    entry.recipients.map((r) => [r.playerId, r.xp ?? 0] as const)
  );

/** What changed between two versions of an XP entry (pt-BR, for the aside). */
export function describeXpChange(
  before: Record<string, number>,
  after: Record<string, number>,
  nameOf: (id: string) => string
): string {
  const parts: string[] = [];
  for (const id of Object.keys(after)) {
    const first = nameOf(id).split(' ')[0];
    if (!(id in before))
      parts.push(`${first} entrou com +${formatXp(after[id])}`);
    else if (before[id] !== after[id]) {
      parts.push(
        `${first} de +${formatXp(before[id])} para +${formatXp(after[id])}`
      );
    }
  }
  for (const id of Object.keys(before)) {
    if (!(id in after)) parts.push(`${nameOf(id).split(' ')[0]} saiu`);
  }
  return parts.join('; ');
}

// ── Ledger lists ─────────────────────────────────────────────

/** Entries of this forum post first, the rest of the adventure apart. */
export function splitLedgerByPost<T extends { forumPostId?: number }>(
  entries: T[],
  post: number
): { here: T[]; others: T[] } {
  const here: T[] = [];
  const others: T[] = [];
  for (const e of entries) (e.forumPostId === post ? here : others).push(e);
  return { here, others };
}

// ── Catalog search ───────────────────────────────────────────

export const normalizeText = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

interface ISearchable {
  _id: string;
  name: string;
  kind: string;
  categoryKey: string;
  tier: string | null;
}

/** Catalog items the narrator may hand out: no services, matching filters. */
export function searchCatalog<T extends ISearchable>(
  items: T[],
  filter: {
    query: string;
    categoryKey: string;
    tiers: string[];
  },
  limit = 8
): { list: T[]; total: number } {
  const needle = normalizeText(filter.query.trim());
  const matches = items.filter(
    (item) =>
      item.kind !== 'service' &&
      (!filter.categoryKey || item.categoryKey === filter.categoryKey) &&
      (filter.tiers.length === 0 ||
        (item.tier !== null && filter.tiers.includes(item.tier))) &&
      (!needle || normalizeText(item.name).includes(needle))
  );
  return { list: matches.slice(0, limit), total: matches.length };
}
