// Pure rules of the adventure finish screen (no database, no network, no
// React): the group receipt, the per-character values and the request body.

import { adventureLabel } from './adventure';
import { creatureXp, formatXp } from './xp';

/**
 * Most XP one character can receive in a single grant. A copy of
 * `XP_GRANT_MAX` in `services/levelUp.service.ts` (that module touches the
 * database, so the browser cannot import it); a test keeps them equal.
 */
export const GROUP_XP_MAX = 1_000_000;

/**
 * Most gil one character can receive in a single delivery. The server's
 * `GIL_GRANT_MAX` (lib/adventureLedger.ts) is this same value; a test keeps
 * them equal.
 */
export const GROUP_GIL_MAX = 1_000_000;
/** Longest reason of a bonus (same as `REASON_MAX` of the ledger). */
export const BONUS_REASON_MAX = 120;

export interface IReceiptLine {
  line: string;
  /** Value for a non-creature line. */
  value: number;
  /** A creature line is computed against the level of each character. */
  creature?: { lvl: number; qty: number };
}

export interface IReceiptTarget {
  id: string;
  name: string;
  /** Sealed level. */
  level: number;
  /** XP pool counted from the start of the sealed level. */
  xp: number;
}

export type XpValue = { n: number } | { err: string };

/** What a line is worth to a character of this level. */
export const lineValue = (l: IReceiptLine, level: number): number =>
  l.creature ? creatureXp(l.creature.lvl, level) * l.creature.qty : l.value;

/** The receipt total for a character of this level. */
export const receiptValue = (lines: IReceiptLine[], level: number): number =>
  lines.reduce((sum, l) => sum + lineValue(l, level), 0);

/** Parses a typed per-character value: whole number, no sign, within the cap. */
export function parseXpInput(text: string): XpValue {
  const s = text.trim().replace(/\./g, '');
  if (s === '') return { err: 'Informe um valor (0 vale).' };
  if (!/^\d+$/.test(s)) {
    return { err: 'Só inteiros, sem sinal. Correção vai pela ficha.' };
  }
  const n = Number(s);
  if (n > GROUP_XP_MAX) {
    return { err: `O máximo é ${formatXp(GROUP_XP_MAX)} XP por personagem.` };
  }
  return { n };
}

/** A character's value: the typed adjustment if there is one, else the receipt. */
export function targetValue(
  lines: IReceiptLine[],
  target: IReceiptTarget,
  adjust?: string
): XpValue {
  if (adjust !== undefined) return parseXpInput(adjust);
  const n = receiptValue(lines, target.level);
  return n > GROUP_XP_MAX
    ? { err: `O máximo é ${formatXp(GROUP_XP_MAX)} XP por personagem.` }
    : { n };
}

/** Lowest and highest receipt value over the group (before adjustments). */
export function receiptRange(lines: IReceiptLine[], targets: IReceiptTarget[]) {
  const values = targets.map((t) => receiptValue(lines, t.level));
  return values.length
    ? { min: Math.min(...values), max: Math.max(...values) }
    : { min: 0, max: 0 };
}

/** "+300" or "+300–500". */
export const rangeText = (min: number, max: number) =>
  `+${formatXp(min)}${min === max ? '' : `–${formatXp(max)}`}`;

/** The most common value; the first one met among equally common ones. */
function mostCommon(values: number[]): number {
  const count = new Map<number, number>();
  for (const v of values) count.set(v, (count.get(v) ?? 0) + 1);
  let best = values[0] ?? 0;
  let bestCount = 0;
  for (const [v, c] of count) {
    if (c > bestCount) {
      best = v;
      bestCount = c;
    }
  }
  return best;
}

export interface IFinishBody {
  xpAll: number;
  /** Named sources of `xpAll`, listed one by one in the report (sum = xpAll). */
  xpSources?: { label: string; value: number }[];
  overrides?: Record<string, number>;
  /** Individual free XP, reason required: `{ playerId: { xp, reason } }`. */
  bonus?: Record<string, { xp: number; reason: string }>;
  /** Mission gil of the whole group. */
  gilAll?: number;
  /** REPLACES the mission gil of that character (the ledger gil still adds). */
  gilOverrides?: Record<string, number>;
  /** Fingerprint of the open ledger entries the narrator reviewed. */
  ledgerSeal?: string;
  /** Label of the receipt line in the sheet diary. */
  receiptLabel?: string;
  /** Forum post of the finish card (positive integer), kept on the round. */
  finishPostId?: number;
}

/**
 * The request body. `xpAll` is the receipt value most characters get; only
 * those who differ (a creature line against another level, or a typed
 * adjustment) travel in `overrides`. Null when any value is invalid.
 */
export function buildFinishBody(
  lines: IReceiptLine[],
  targets: IReceiptTarget[],
  adjust: Record<string, string>
): IFinishBody | null {
  const values: number[] = [];
  for (const t of targets) {
    const v = targetValue(lines, t, adjust[t.id]);
    if ('err' in v) return null;
    values.push(v.n);
  }
  // Adjusted characters do not vote: they are overrides by definition.
  const voters = targets.flatMap((t, i) =>
    adjust[t.id] === undefined ? [values[i]] : []
  );
  const xpAll = mostCommon(voters.length ? voters : values);
  const overrides: Record<string, number> = {};
  targets.forEach((t, i) => {
    if (values[i] !== xpAll) overrides[t.id] = values[i];
  });
  return Object.keys(overrides).length ? { xpAll, overrides } : { xpAll };
}

/** Most sources of the group XP the server takes (`XP_SOURCES_MAX`). */
export const FINISH_SOURCES_MAX = 10;
const SOURCE_LABEL_MAX = 60;

/**
 * The receipt lines as named sources of `xpAll`. A creature line is worth
 * different amounts at different levels, so the values are those of a
 * character who gets exactly `xpAll`; the sum is `xpAll` by construction.
 * Undefined when there is no such character, nothing to list, or too many.
 */
export function receiptSources(
  lines: IReceiptLine[],
  targets: IReceiptTarget[],
  adjust: Record<string, string>,
  xpAll: number
): { label: string; value: number }[] | undefined {
  const ref = targets.find(
    (t) => adjust[t.id] === undefined && receiptValue(lines, t.level) === xpAll
  );
  if (!ref) return undefined;
  const parts = lines
    .map((l) => ({
      label: l.line.trim().slice(0, SOURCE_LABEL_MAX) || 'Fonte de XP',
      value: lineValue(l, ref.level),
    }))
    .filter((p) => p.value > 0);
  return parts.length > 0 && parts.length <= FINISH_SOURCES_MAX
    ? parts
    : undefined;
}

const isGil = (v: number) =>
  Number.isInteger(v) && v >= 0 && v <= GROUP_GIL_MAX;

/**
 * The complete request body: the receipt (`buildFinishBody`) plus the free
 * bonus, the mission gil and the seal of the ledger the narrator reviewed.
 * Bonus entries with no XP are dropped; one with XP and no reason makes the
 * whole body null (so does any invalid value), and so does a missing seal.
 */
export function buildFullFinishBody(args: {
  lines: IReceiptLine[];
  targets: IReceiptTarget[];
  adjust: Record<string, string>;
  bonus?: Record<string, { xp: number; reason: string }>;
  gilAll?: number;
  gilOverrides?: Record<string, number>;
  ledgerSeal: string;
  receiptLabel?: string;
}): IFinishBody | null {
  const base = buildFinishBody(args.lines, args.targets, args.adjust);
  if (!base || typeof args.ledgerSeal !== 'string') return null;
  const body: IFinishBody = { ...base };
  const sources = receiptSources(
    args.lines,
    args.targets,
    args.adjust,
    base.xpAll
  );
  if (sources) body.xpSources = sources;

  const bonus: Record<string, { xp: number; reason: string }> = {};
  for (const [id, b] of Object.entries(args.bonus ?? {})) {
    if (!b.xp) continue;
    const reason = b.reason.trim();
    if (
      !Number.isInteger(b.xp) ||
      b.xp < 1 ||
      b.xp > GROUP_XP_MAX ||
      !reason ||
      reason.length > BONUS_REASON_MAX
    ) {
      return null;
    }
    bonus[id] = { xp: b.xp, reason };
  }
  if (Object.keys(bonus).length) body.bonus = bonus;

  const gilAll = args.gilAll ?? 0;
  if (!isGil(gilAll)) return null;
  if (gilAll > 0) body.gilAll = gilAll;
  const gilOverrides = args.gilOverrides ?? {};
  for (const v of Object.values(gilOverrides)) if (!isGil(v)) return null;
  if (Object.keys(gilOverrides).length) body.gilOverrides = { ...gilOverrides };

  body.ledgerSeal = args.ledgerSeal;
  const label = args.receiptLabel?.trim();
  if (label) {
    if (label.length > BONUS_REASON_MAX) return null;
    body.receiptLabel = label;
  }
  return body;
}

/**
 * The reason the server writes in each sheet's diary. It does not accept one
 * from the client, so the screen only shows it.
 */
export const finishReason = (topicId: number, title?: string | null) =>
  `Aventura: ${adventureLabel(topicId, title)}`;
