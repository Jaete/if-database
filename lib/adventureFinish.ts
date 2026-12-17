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
  overrides?: Record<string, number>;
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

/**
 * The reason the server writes in each sheet's diary. It does not accept one
 * from the client, so the screen only shows it.
 */
export const finishReason = (topicId: number, title?: string | null) =>
  `Aventura: ${adventureLabel(topicId, title)}`;
