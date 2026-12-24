/**
 * Die-based pools of a class 2.0: hit points and energy (Chi) grow by the same
 * rule, each with its own die and attribute.
 */

import { hpGainOf } from '../levelUp';
import { type AttributeKey, modifierOf } from '../stats';
import { MAX_LEVEL } from '../xp';

/** "d10" → 10; `null` while the class has no die. */
export function hitDieSides(hitDie: string | undefined): number | null {
  const sides = Number(hitDie?.match(/d(\d{1,3})\b/i)?.[1]);
  return Number.isFinite(sides) && sides >= 2 ? sides : null;
}

/** The fixed value offered instead of rolling: half the die (d10 → 5). */
export const fixedHpGain = (die: number) => Math.floor(die / 2);

/**
 * Maximum HP from the die results of levels 2 onwards (`null` = the fixed half).
 * Level 1 is the full die. CON is the current modifier for every level, which is
 * what makes it retroactive; as elsewhere in the sheet, no level gives less
 * than 1. Throws `RangeError` on a result the die cannot give, or on more
 * results than the level cap has room for.
 */
export function maxHp(
  die: number,
  rolls: readonly (number | null)[],
  conMod: number,
  label = 'vida'
): number {
  if (!Array.isArray(rolls) || rolls.length > MAX_LEVEL - 1) {
    throw new RangeError(
      `São no máximo ${MAX_LEVEL - 1} rolagens de ${label}.`
    );
  }
  // `Array.from` turns holes into `undefined`, which is refused too.
  const gains = Array.from(rolls, (roll) => {
    if (roll === null) return fixedHpGain(die);
    if (!Number.isInteger(roll) || roll < 1 || roll > die) {
      throw new RangeError(`Rolagem de ${label} inválida para um d${die}.`);
    }
    return roll;
  });
  return [die, ...gains].reduce((sum, base) => sum + hpGainOf(base, conMod), 0);
}

/**
 * A permanent CON change: the maximum moves by what `maxHp` moves, so a manual
 * adjustment on the current maximum is kept and it never goes below 0. Current
 * HP never goes up, and is cut when above the new maximum.
 */
export function applyConChange(
  hp: { current: number; max: number },
  die: number,
  rolls: readonly (number | null)[],
  oldMod: number,
  newMod: number
): { current: number; max: number } {
  const delta = maxHp(die, rolls, newMod) - maxHp(die, rolls, oldMod);
  const max = Math.max(0, hp.max + delta);
  return { max, current: Math.min(hp.current, max) };
}

/** A pool of a class: the die and the attribute that feed it. */
export interface IPoolRule {
  die: number;
  attribute: AttributeKey;
  /** Used in error messages. */
  label?: string;
}

type TScores = Partial<Record<AttributeKey, number>>;

/** Maximum of a pool (Chi: d8 and CON), from the permanent scores. */
export const maxPool = (
  { die, attribute, label }: IPoolRule,
  rolls: readonly (number | null)[],
  scores: TScores
) => maxHp(die, rolls, modifierOf(scores[attribute]), label);

/**
 * A permanent attribute change on a pool, retroactive as in `applyConChange`:
 * spent points are not recovered. Temporary bonuses must not be in the scores.
 */
export const applyPoolChange = (
  pool: { current: number; max: number },
  { die, attribute }: IPoolRule,
  rolls: readonly (number | null)[],
  before: TScores,
  after: TScores
) =>
  applyConChange(
    pool,
    die,
    rolls,
    modifierOf(before[attribute]),
    modifierOf(after[attribute])
  );
