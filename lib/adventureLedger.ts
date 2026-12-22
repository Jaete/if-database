// Pure rules of the adventure ledger (no database, no React): validation of
// what the narrator registers during the adventure and the consolidation the
// finish screen shows. Ids are strings here so the browser can import it.

import { GROUP_GIL_MAX, GROUP_XP_MAX } from './adventureFinish';

export const XP_MAX = GROUP_XP_MAX;
export const GIL_GRANT_MAX = GROUP_GIL_MAX;
export const LEDGER_MAX = 300;
/** Distinct item lines PER RECIPIENT in one entry (repeats are summed). */
export const ENTRY_ITEMS_MAX = 20;
export const ITEM_QTY_MAX = 999;
export const REASON_MAX = 120;

export interface ILedgerItem {
  itemId: string;
  name: string;
  qty: number;
}

export interface ILedgerRecipientInput {
  playerId: string;
  xp?: number;
  gil?: number;
  items?: ILedgerItem[];
}

export interface ILedgerInput {
  kind: 'xp' | 'item';
  recipients: ILedgerRecipientInput[];
  reason?: string;
  forumPostId?: number;
}

export type ParseResult<T> =
  { ok: true; value: T } | { ok: false; error: string };

export interface IXpLine {
  line: string;
  value: number;
}

export interface IBonus {
  xp: number;
  reason: string;
}

/** Shape of an entry for the pure functions (server docs and client JSON). */
export interface ILedgerEntryLike {
  _id: string | { toString(): string };
  rev: number;
  status: 'open' | 'settled';
  kind: 'xp' | 'item';
  reason?: string;
  forumPostId?: number;
  recipients: {
    playerId: string | { toString(): string };
    xp?: number;
    gil?: number;
    items?: {
      itemId: string | { toString(): string };
      name: string;
      qty: number;
    }[];
  }[];
}

export type SourceScope = 'group' | 'individual';
export type SourceKind = 'source' | 'bonus' | 'entry';

/** An XP line with where it came from (same order as `xpLines`). */
export interface IXpOrigin extends IXpLine {
  scope: SourceScope;
  kind: SourceKind;
  entryId?: string;
  forumPostId?: number;
}

export interface IGilOrigin {
  value: number;
  source: 'mission' | 'entry';
  scope: SourceScope;
  entryId?: string;
  forumPostId?: number;
  reason?: string;
}

export interface IItemOrigin extends ILedgerItem {
  entryId?: string;
  forumPostId?: number;
}

export interface IParticipantTotal {
  xp: number;
  xpLines: IXpLine[];
  gil: number;
  /** Summed by item: what the delivery writes to the sheet. */
  items: ILedgerItem[];
  /** The same values, one per origin (audit and report). */
  xpOrigins: IXpOrigin[];
  gilOrigins: IGilOrigin[];
  itemOrigins: IItemOrigin[];
}

/** A source of the whole round: the group receipt or a ledger entry. */
export interface IRoundSourceLike {
  line: string;
  unit: 'xp' | 'gil' | 'item';
  value: number;
  scope: SourceScope;
  kind: SourceKind;
  recipients: 'all' | string[];
  entryId?: string;
  forumPostId?: number;
  entryKind?: 'xp' | 'item';
}

const OBJECT_ID = /^[0-9a-f]{24}$/i;
const DANGEROUS = ['__proto__', 'constructor', 'prototype'];

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** True when the object carries a prototype-pollution key of its own. */
const dangerous = (o: object) =>
  Object.getOwnPropertyNames(o).some((k) => DANGEROUS.includes(k));

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

const fail = (error: string): { ok: false; error: string } => ({
  ok: false,
  error,
});

const idOf = (v: string | { toString(): string }) => String(v);

function parseReason(raw: unknown, required: boolean): ParseResult<string> {
  if (raw === undefined || raw === null) raw = '';
  if (typeof raw !== 'string') return fail('Motivo inválido.');
  const reason = raw.trim();
  if (required && !reason) return fail('Informe o motivo.');
  if (reason.length > REASON_MAX) {
    return fail(`O motivo tem no máximo ${REASON_MAX} caracteres.`);
  }
  return { ok: true, value: reason };
}

function parseItems(raw: unknown): ParseResult<ILedgerItem[]> {
  if (raw === undefined || raw === null) return { ok: true, value: [] };
  if (!Array.isArray(raw)) return fail('Itens inválidos.');
  const sum = new Map<string, ILedgerItem>();
  for (const it of raw) {
    if (!isObject(it) || dangerous(it)) return fail('Item inválido.');
    if (typeof it.itemId !== 'string' || !OBJECT_ID.test(it.itemId)) {
      return fail('Item inválido.');
    }
    if (typeof it.name !== 'string' || !it.name.trim()) {
      return fail('Item sem nome.');
    }
    if (!isInt(it.qty, 1, ITEM_QTY_MAX)) {
      return fail(`A quantidade vai de 1 a ${ITEM_QTY_MAX}.`);
    }
    const key = it.itemId.toLowerCase();
    const prev = sum.get(key);
    if (prev) {
      prev.qty += it.qty;
      if (prev.qty > ITEM_QTY_MAX) {
        return fail(`A quantidade vai de 1 a ${ITEM_QTY_MAX}.`);
      }
    } else {
      sum.set(key, { itemId: key, name: it.name.trim(), qty: it.qty });
    }
  }
  if (sum.size > ENTRY_ITEMS_MAX) {
    return fail(`No máximo ${ENTRY_ITEMS_MAX} itens por personagem.`);
  }
  return { ok: true, value: [...sum.values()] };
}

/** Validates a ledger entry from a request body. */
export function parseLedgerInput(raw: unknown): ParseResult<ILedgerInput> {
  if (!isObject(raw) || dangerous(raw)) return fail('Lançamento inválido.');
  const kind = raw.kind;
  if (kind !== 'xp' && kind !== 'item')
    return fail('Tipo de lançamento inválido.');
  if (!Array.isArray(raw.recipients) || raw.recipients.length === 0) {
    return fail('Marque ao menos um personagem.');
  }
  const seen = new Set<string>();
  const recipients: ILedgerRecipientInput[] = [];
  for (const r of raw.recipients) {
    if (!isObject(r) || dangerous(r)) return fail('Personagem inválido.');
    if (typeof r.playerId !== 'string' || !OBJECT_ID.test(r.playerId)) {
      return fail('Personagem inválido.');
    }
    const playerId = r.playerId.toLowerCase();
    if (seen.has(playerId)) return fail('Personagem repetido.');
    seen.add(playerId);

    if (kind === 'xp') {
      if (r.gil !== undefined || (r.items !== undefined && r.items !== null)) {
        return fail('Lançamento de XP não leva itens nem gil.');
      }
      if (!isInt(r.xp, 1, XP_MAX)) {
        return fail(`O XP de cada personagem vai de 1 a ${XP_MAX}.`);
      }
      recipients.push({ playerId, xp: r.xp });
      continue;
    }

    if (r.xp !== undefined) return fail('Lançamento de item não leva XP.');
    let gil = 0;
    if (r.gil !== undefined && r.gil !== null) {
      if (!isInt(r.gil, 0, GIL_GRANT_MAX)) {
        return fail(`O gil vai de 0 a ${GIL_GRANT_MAX}.`);
      }
      gil = r.gil;
    }
    const items = parseItems(r.items);
    if (!items.ok) return items;
    if (items.value.length === 0 && gil === 0) {
      return fail('Cada personagem precisa de ao menos um item ou gil.');
    }
    const rec: ILedgerRecipientInput = { playerId };
    if (items.value.length) rec.items = items.value;
    if (gil > 0) rec.gil = gil;
    recipients.push(rec);
  }

  const reason = parseReason(raw.reason, kind === 'xp');
  if (!reason.ok) return reason;
  const value: ILedgerInput = { kind, recipients };
  if (reason.value) value.reason = reason.value;
  if (raw.forumPostId !== undefined && raw.forumPostId !== null) {
    if (!isInt(raw.forumPostId, 1, Number.MAX_SAFE_INTEGER)) {
      return fail('Mensagem do fórum inválida.');
    }
    value.forumPostId = raw.forumPostId;
  }
  return { ok: true, value };
}

/** Free XP bonus of the finish: `{ playerId: { xp, reason } }`. */
export function parseBonus(raw: unknown): ParseResult<Record<string, IBonus>> {
  const out: Record<string, IBonus> = Object.create(null);
  if (raw === undefined || raw === null) return { ok: true, value: out };
  if (!isObject(raw) || dangerous(raw)) return fail('Bônus inválido.');
  for (const key of Object.keys(raw)) {
    if (!OBJECT_ID.test(key)) return fail('Bônus inválido.');
    const b = raw[key];
    if (!isObject(b) || dangerous(b)) return fail('Bônus inválido.');
    if (!isInt(b.xp, 1, XP_MAX)) {
      return fail(`O bônus vai de 1 a ${XP_MAX} XP.`);
    }
    const reason = parseReason(b.reason, true);
    if (!reason.ok) return fail('Todo bônus precisa de motivo.');
    out[key.toLowerCase()] = { xp: b.xp, reason: reason.value };
  }
  return { ok: true, value: out };
}

export const XP_SOURCES_MAX = 10;
export const XP_SOURCE_LABEL_MAX = 60;

export interface IXpSource {
  line: string;
  value: number;
}

/**
 * The group XP split in named sources: `[{ label, value }]`, at most 10, each
 * value a whole number from 0. Their sum is the group XP of the round.
 */
export function parseXpSources(raw: unknown): ParseResult<IXpSource[]> {
  if (!Array.isArray(raw) || raw.length > XP_SOURCES_MAX) {
    return fail(`Use até ${XP_SOURCES_MAX} fontes de XP.`);
  }
  const out: IXpSource[] = [];
  for (const item of raw) {
    if (!isObject(item) || dangerous(item))
      return fail('Fonte de XP inválida.');
    const label = typeof item.label === 'string' ? item.label.trim() : '';
    if (!label || label.length > XP_SOURCE_LABEL_MAX) {
      return fail(
        `O nome de cada fonte vai de 1 a ${XP_SOURCE_LABEL_MAX} caracteres.`
      );
    }
    if (!isInt(item.value, 0, XP_MAX)) {
      return fail(`O XP de cada fonte vai de 0 a ${XP_MAX}.`);
    }
    out.push({ line: label, value: item.value });
  }
  return { ok: true, value: out };
}

/** Individual gil adjustments of the finish: `{ playerId: gil }`. */
export function parseGilOverrides(
  raw: unknown
): ParseResult<Record<string, number>> {
  const out: Record<string, number> = Object.create(null);
  if (raw === undefined || raw === null) return { ok: true, value: out };
  if (!isObject(raw) || dangerous(raw)) return fail('Gil inválido.');
  for (const key of Object.keys(raw)) {
    if (!OBJECT_ID.test(key)) return fail('Gil inválido.');
    const v = raw[key];
    if (!isInt(v, 0, GIL_GRANT_MAX)) {
      return fail(`O gil vai de 0 a ${GIL_GRANT_MAX}.`);
    }
    out[key.toLowerCase()] = v;
  }
  return { ok: true, value: out };
}

/**
 * What each character receives at the finish. Only 'open' entries count.
 * - `receipt`: the group XP of the mission/sources, as one line `line`
 *   (default 'Recibo da aventura'); `xpOverrides` replace `xpAll` per player.
 *   Skipped when it is 0.
 * - `gilAll`: the mission gil for the group; `gilOverrides` replace it per
 *   player. It is added to the gil of the ledger entries.
 * - `playerIds`: participants that must appear even with nothing to receive.
 */
export function participantTotals(args: {
  entries: ILedgerEntryLike[];
  receipt?: {
    xpAll: number;
    xpOverrides?: Record<string, number>;
    line?: string;
    /** Named sources of `xpAll` (their sum is `xpAll`); replace `line`. */
    sources?: IXpSource[];
  };
  bonus?: Record<string, IBonus>;
  gilAll?: number;
  gilOverrides?: Record<string, number>;
  playerIds?: string[];
}): Record<string, IParticipantTotal> {
  const out: Record<string, IParticipantTotal> = Object.create(null);
  const of = (id: string) =>
    (out[id] ??= {
      xp: 0,
      xpLines: [],
      gil: 0,
      items: [],
      xpOrigins: [],
      gilOrigins: [],
      itemOrigins: [],
    });
  for (const id of [
    ...(args.playerIds ?? []),
    ...Object.keys(args.bonus ?? {}),
    ...Object.keys(args.gilOverrides ?? {}),
    ...Object.keys(args.receipt?.xpOverrides ?? {}),
  ]) {
    of(id);
  }

  for (const e of args.entries) {
    if (e.status !== 'open') continue;
    for (const r of e.recipients) {
      const t = of(idOf(r.playerId));
      const origin = {
        entryId: idOf(e._id),
        ...(e.forumPostId !== undefined ? { forumPostId: e.forumPostId } : {}),
      };
      if (e.kind === 'xp' && r.xp) {
        t.xp += r.xp;
        const line = e.reason ?? 'XP';
        t.xpLines.push({ line, value: r.xp });
        t.xpOrigins.push({
          line,
          value: r.xp,
          scope: 'individual',
          kind: 'entry',
          ...origin,
        });
      }
      if (e.kind === 'item') {
        t.gil += r.gil ?? 0;
        if (r.gil) {
          t.gilOrigins.push({
            value: r.gil,
            source: 'entry',
            scope: 'individual',
            ...origin,
            ...(e.reason ? { reason: e.reason } : {}),
          });
        }
        for (const it of r.items ?? []) {
          const id = idOf(it.itemId);
          t.itemOrigins.push({
            itemId: id,
            name: it.name,
            qty: it.qty,
            ...origin,
          });
          const prev = t.items.find((x) => x.itemId === id);
          if (prev) prev.qty += it.qty;
          else t.items.push({ itemId: id, name: it.name, qty: it.qty });
        }
      }
    }
  }

  const { receipt, bonus, gilAll = 0, gilOverrides } = args;
  for (const id of Object.keys(out)) {
    const t = out[id];
    const base = receipt ? (receipt.xpOverrides?.[id] ?? receipt.xpAll) : 0;
    if (base > 0) {
      t.xp += base;
      const replaced = receipt?.xpOverrides?.[id] !== undefined;
      // A value replaced for this character is one line of their own; the
      // named sources only describe what the group got.
      const parts =
        !replaced && receipt?.sources?.length
          ? receipt.sources.filter((s) => s.value > 0)
          : [{ line: receipt?.line ?? 'Recibo da aventura', value: base }];
      t.xpLines.unshift(
        ...parts.map((s) => ({ line: s.line, value: s.value }))
      );
      t.xpOrigins.unshift(
        ...parts.map((s) => ({
          line: s.line,
          value: s.value,
          scope: replaced ? ('individual' as const) : ('group' as const),
          kind: 'source' as const,
        }))
      );
    }
    const b = bonus?.[id];
    if (b) {
      t.xp += b.xp;
      t.xpLines.push({ line: b.reason, value: b.xp });
      t.xpOrigins.push({
        line: b.reason,
        value: b.xp,
        scope: 'individual',
        kind: 'bonus',
      });
    }
    const mission = gilOverrides?.[id] ?? gilAll;
    t.gil += mission;
    if (mission > 0) {
      t.gilOrigins.unshift({
        value: mission,
        source: 'mission',
        scope: gilOverrides?.[id] !== undefined ? 'individual' : 'group',
      });
    }
  }
  return out;
}

const idsOf = (ids: string[], all: string[]): 'all' | string[] =>
  all.length > 0 && all.every((i) => ids.includes(i)) ? 'all' : ids;

/**
 * The sources of a round, for the top of the report: the group receipt, the
 * group mission gil and every ledger entry that was settled (split by value
 * when its recipients got different amounts).
 */
export function roundSources(args: {
  entries: ILedgerEntryLike[];
  xpAll: number;
  receiptLabel?: string;
  /** Named sources of `xpAll`: each one is a group source of the report. */
  xpSources?: IXpSource[];
  gilAll?: number;
  playerIds: string[];
}): IRoundSourceLike[] {
  const out: IRoundSourceLike[] = [];
  if (args.xpSources?.length) {
    for (const s of args.xpSources) {
      if (s.value <= 0) continue;
      out.push({
        line: s.line,
        unit: 'xp',
        value: s.value,
        scope: 'group',
        kind: 'source',
        recipients: 'all',
      });
    }
  } else if (args.xpAll > 0) {
    out.push({
      line: args.receiptLabel ?? 'Recibo da aventura',
      unit: 'xp',
      value: args.xpAll,
      scope: 'group',
      kind: 'source',
      recipients: 'all',
    });
  }
  if ((args.gilAll ?? 0) > 0) {
    out.push({
      line: 'Gil da missão',
      unit: 'gil',
      value: args.gilAll as number,
      scope: 'group',
      kind: 'source',
      recipients: 'all',
    });
  }
  for (const e of args.entries) {
    if (e.status !== 'open') continue;
    const base = {
      scope: 'individual' as const,
      kind: 'entry' as const,
      entryId: idOf(e._id),
      entryKind: e.kind,
      ...(e.forumPostId !== undefined ? { forumPostId: e.forumPostId } : {}),
    };
    const byValue = (
      unit: 'xp' | 'gil',
      pick: (r: ILedgerEntryLike['recipients'][number]) => number | undefined,
      line: string
    ) => {
      const groups = new Map<number, string[]>();
      for (const r of e.recipients) {
        const v = pick(r);
        if (!v) continue;
        groups.set(v, [...(groups.get(v) ?? []), idOf(r.playerId)]);
      }
      for (const [value, ids] of groups) {
        out.push({
          ...base,
          line,
          unit,
          value,
          recipients: idsOf(ids, args.playerIds),
        });
      }
    };
    if (e.kind === 'xp') {
      byValue('xp', (r) => r.xp, e.reason ?? 'XP');
    } else {
      byValue('gil', (r) => r.gil, e.reason ?? 'Gil');
      const holders = e.recipients.filter((r) => r.items?.length);
      if (holders.length) {
        out.push({
          ...base,
          line: e.reason ?? 'Itens',
          unit: 'item',
          value: holders.reduce(
            (n, r) => n + (r.items ?? []).reduce((m, i) => m + i.qty, 0),
            0
          ),
          recipients: idsOf(
            holders.map((r) => idOf(r.playerId)),
            args.playerIds
          ),
        });
      }
    }
  }
  return out;
}

/** Stable fingerprint of the open entries (`id:rev`, sorted). */
export function ledgerSeal(entries: ILedgerEntryLike[]): string {
  return entries
    .filter((e) => e.status === 'open')
    .map((e) => `${idOf(e._id)}:${e.rev}`)
    .sort()
    .join(',');
}
