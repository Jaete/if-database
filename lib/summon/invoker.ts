/**
 * The summoner's numbers, read from a player sheet. Pure. What the sheet lacks
 * stays absent: a formula that needs it stays open instead of counting zero.
 */
import type { IPlayerStats } from '../../db/citizens/citizen';
import type { IStats } from '../../db/creatures/creatures';
import { modifierOf, type AttributeKey } from '../stats';
import type { IInvokerContext } from './formula';

export interface IInvokerSheet {
  level?: number | null;
  proficiencyBonus?: number | null;
  playerStats?: IPlayerStats | null;
  stats?: IStats | null;
}

const ATTRIBUTE_KEYS: AttributeKey[] = [
  'str',
  'dex',
  'con',
  'int',
  'wis',
  'cha',
];

/** Old sheets may hold numbers as text; anything else is absent. */
const wholeOf = (value: unknown): number | undefined => {
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (typeof value === 'string' && !value.trim()) return undefined;
  const number = Number(value);
  return Number.isInteger(number) ? number : undefined;
};

export function invokerContextOf(sheet: IInvokerSheet): IInvokerContext {
  const mods: IInvokerContext['mods'] = {};
  const scores: IInvokerContext['scores'] = {};
  for (const key of ATTRIBUTE_KEYS) {
    const detail = sheet.playerStats?.[key];
    const score = wholeOf(detail?.total) ?? wholeOf(sheet.stats?.[key]);
    const mod =
      wholeOf(detail?.modifier) ??
      (score === undefined ? undefined : modifierOf(score));
    if (score !== undefined) scores[key] = score;
    if (mod !== undefined) mods[key] = mod;
  }
  const level = wholeOf(sheet.level);
  // The sheet treats 0 as not filled in. Only here: a modifier of 0 is real.
  const proficiency = wholeOf(sheet.proficiencyBonus) || undefined;
  return {
    ...(level === undefined ? {} : { level }),
    ...(proficiency === undefined ? {} : { proficiency }),
    mods,
    scores,
  };
}
