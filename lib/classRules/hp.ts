/**
 * Die-based pools of a class 2.0: hit points and energy (Chi) grow by the same
 * rule, each with its own die and attribute.
 */

import type { IClassKit } from '../../db/classes/classKit.d';
import { ATTRIBUTE_LABELS, hpGainOf } from '../levelUp';
import { type AttributeKey, modifierOf } from '../stats';
import { MAX_LEVEL } from '../xp';
import type { ISheetChoice } from './types';

/** "d10" → 10; `null` while the class has no die. */
export function hitDieSides(hitDie: string | undefined): number | null {
  const sides = Number(hitDie?.match(/d(\d{1,3})\b/i)?.[1]);
  return Number.isFinite(sides) && sides >= 2 ? sides : null;
}

/** HP die of the sheet: the archetype's own, else the class's. */
export const hpDieOf = (
  kit: Pick<IClassKit, 'archetypes' | 'hitDie'>,
  archetypeId: string | null | undefined
): number | null =>
  hitDieSides(kit.archetypes.find((a) => a.id === archetypeId)?.hitDie) ??
  hitDieSides(kit.hitDie);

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
  return shiftPool(hp, maxHp(die, rolls, newMod) - maxHp(die, rolls, oldMod));
}

/**
 * The Chi die in force at `level` with the archetype: the archetype's own from
 * its `fromLevel` on, whenever it was taken, else the class die. Level 1 is
 * always the class die.
 */
export function energyDieAt(
  kit: Pick<IClassKit, 'archetypes'>,
  classDie: number,
  archetypeId: string | null | undefined,
  level: number
): number {
  return (
    hitDieSides(chiRuleAt(kit, archetypeId, level)?.die) ?? Number(classDie)
  );
}

/** The archetype's Chi rule in force at `level`; level 1 is always the class. */
function chiRuleAt(
  kit: Pick<IClassKit, 'archetypes'>,
  archetypeId: string | null | undefined,
  level: number
) {
  if (level <= 1) return undefined;
  return kit.archetypes
    .find((a) => a.id === archetypeId)
    ?.energy?.filter((e) => e.pool === 'chi' && e.fromLevel <= level)
    .sort((a, b) => b.fromLevel - a.fromLevel)[0];
}

/** The level 1 choice set of a class that lets the player pick the attribute. */
export const ENERGY_ATTRIBUTE_SET = 'atributo-energetico';

/** The attribute the class itself feeds Chi with: the one chosen, else CON. */
export function classEnergyAttribute(
  choices: readonly ISheetChoice[] | undefined
): AttributeKey {
  const chosen = choices?.find(
    (c) => c.setId === ENERGY_ATTRIBUTE_SET
  )?.optionId;
  const found = (Object.keys(ATTRIBUTE_LABELS) as AttributeKey[]).find(
    (k) => ATTRIBUTE_LABELS[k][0].toLowerCase() === chosen
  );
  return found ?? 'con';
}

/**
 * The attribute that feeds the Chi of `level`: the class's (see
 * `classEnergyAttribute`) unless an archetype rule swaps it.
 */
export const energyAttributeAt = (
  kit: Pick<IClassKit, 'archetypes'>,
  archetypeId: string | null | undefined,
  level: number,
  choices?: readonly ISheetChoice[]
): AttributeKey =>
  chiRuleAt(kit, archetypeId, level)?.attribute ??
  classEnergyAttribute(choices);

/** A Mana reserve: its die, attribute and first eligible level. */
export interface IManaRule {
  die: number;
  attribute: AttributeKey;
  fromLevel: number;
}

/** The archetype's reserve, else the class's; `null` when neither gives Mana. */
export function manaRuleOf(
  kit: Pick<IClassKit, 'archetypes' | 'energy'>,
  archetypeId: string | null | undefined
): IManaRule | null {
  const isMana = (e: { pool: string }) => e.pool === 'mana';
  const rule =
    kit.archetypes.find((a) => a.id === archetypeId)?.energy?.find(isMana) ??
    kit.energy?.find(isMana);
  const die = hitDieSides(rule?.die);
  return rule && die
    ? { die, attribute: rule.attribute, fromLevel: rule.fromLevel }
    : null;
}

/**
 * A level gain recorded on `recordedDie`, as worth on `die`: moved by the
 * difference of the fixed values, never above what the die itself gives, floor
 * 1. Derived every time, never stored.
 */
export const convertedGain = (
  gain: number,
  recordedDie: number,
  die: number,
  conMod: number
) =>
  Math.max(
    1,
    Math.min(die + conMod, gain + fixedHpGain(die) - fixedHpGain(recordedDie))
  );

/**
 * The same move for a level whose attribute is not the one it was recorded
 * with: the die result is converted (within 1 and the new die) and then takes
 * the new modifier.
 */
export const energyGain = (
  base: number,
  recordedDie: number,
  die: number,
  mod: number
) =>
  hpGainOf(
    Math.max(
      1,
      Math.min(die, base + fixedHpGain(die) - fixedHpGain(recordedDie))
    ),
    mod
  );

/** What a level recorded: the die it used and the roll (`null` = fixed). */
export interface IEnergyRecord {
  die: number;
  roll: number | null;
}

/**
 * Maximum energy. `records` are levels 2 onwards (`null` = no record, which is
 * the fixed value of the die in force). CON is retroactive as in `maxHp`.
 * `swappedModAt` gives the modifier of the levels where another attribute takes
 * the place of CON.
 */
export function maxEnergy(
  classDie: number,
  records: readonly (IEnergyRecord | null)[],
  dieAt: (level: number) => number,
  conMod: number,
  swappedModAt?: (level: number) => number | undefined
): number {
  return records.reduce(
    (sum, record, i) => {
      const die = dieAt(i + 2);
      const swapped = swappedModAt?.(i + 2);
      if (!record) return sum + hpGainOf(fixedHpGain(die), swapped ?? conMod);
      const base = record.roll ?? fixedHpGain(record.die);
      if (swapped !== undefined) {
        return sum + energyGain(base, record.die, die, swapped);
      }
      return (
        sum + convertedGain(hpGainOf(base, conMod), record.die, die, conMod)
      );
    },
    hpGainOf(classDie, conMod)
  );
}

/** A new maximum by difference: current never goes up, max never below 0. */
export function shiftPool(
  pool: { current: number; max: number },
  delta: number
): { current: number; max: number } {
  const max = Math.max(0, pool.max + delta);
  return { max, current: Math.min(pool.current, max) };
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
