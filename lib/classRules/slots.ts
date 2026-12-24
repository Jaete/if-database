/** What the class table gives at each level. */

import type {
  IClassKit,
  IKitLevel,
  IKitPower,
} from '../../db/classDrafts/classKit.d';
import { MAX_LEVEL } from '../xp';
import type { IClassSheet } from './types';

export const clampLevel = (level: number) =>
  Math.min(MAX_LEVEL, Math.max(1, Math.trunc(level) || 1));

/** Table rows up to a level, in level order. */
export const rowsUpTo = (kit: IClassKit, level: number): IKitLevel[] =>
  kit.progression
    .filter((row) => row.level <= clampLevel(level))
    .sort((a, b) => a.level - b.level);

/** One entry per technique slot open at `level`: the slot's level. */
export const slotLevels = (kit: IClassKit, level: number): number[] =>
  rowsUpTo(kit, level).flatMap((row) =>
    Array<number>(row.techniquePicks).fill(row.level)
  );

/** Slots still empty, as slot levels. */
export function openSlots(kit: IClassKit, sheet: IClassSheet): number[] {
  const filled = sheet.techniques.map((t) => t.slotLevel);
  return slotLevels(kit, sheet.level).filter((level) => {
    const i = filled.indexOf(level);
    if (i < 0) return true;
    filled.splice(i, 1);
    return false;
  });
}

export const proficiencyAt = (
  kit: IClassKit,
  level: number
): number | undefined =>
  rowsUpTo(kit, level)
    .reverse()
    .find((row) => row.proficiencyBonus !== undefined)?.proficiencyBonus;

/**
 * Universal development up to a level. A level may give attribute points AND a
 * general talent; both count.
 */
export const universalGains = (kit: IClassKit, level: number) =>
  rowsUpTo(kit, level).reduce(
    (sum, row) => ({
      abilityScorePoints: sum.abilityScorePoints + row.abilityScorePoints,
      generalTalents: sum.generalTalents + row.generalTalents,
    }),
    { abilityScorePoints: 0, generalTalents: 0 }
  );

/**
 * Abilities the sheet has without picking: the class base ones and, only once an
 * archetype is chosen, every archetype milestone already reached. Derived from
 * the level, so a late choice brings the past milestones exactly once.
 */
export function grantedPowers(
  kit: IClassKit,
  sheet: IClassSheet,
  level: number = sheet.level
): IKitPower[] {
  const reached = clampLevel(level);
  return kit.powers
    .filter(
      (p) =>
        p.status !== 'reserved' &&
        (p.level ?? 1) <= reached &&
        (p.origin === 'base' ||
          (p.origin === 'archetype' &&
            !!sheet.archetype &&
            p.archetypeId === sheet.archetype.id))
    )
    .sort((a, b) => (a.level ?? 1) - (b.level ?? 1));
}

/**
 * Techniques are the powers that fill slots. A `shared` power is a rule of an
 * archetype ("Cooperação elemental"): neither picked nor granted as an ability.
 */
export const isTechnique = (power: IKitPower) =>
  power.origin === 'general' || power.origin === 'exclusive';
