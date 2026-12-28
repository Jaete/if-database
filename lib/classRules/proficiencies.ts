/** Proficiencies the sheet has through its archetype and techniques. */

import type {
  IClassKit,
  IKitProficiencyGrant,
  IKitWeaponMatch,
} from '../../db/classes/classKit.d';
import { fold } from '../raceDoc/text';
import type { TSkillGrant } from '../skills';
import { optionSetOf } from './options';
import { grantedPowers, slotLevels } from './slots';
import type { IClassSheet } from './types';

export interface ISheetProficiency extends Omit<
  IKitProficiencyGrant,
  'powerId'
> {
  /** Archetype or technique name. */
  origin: string;
  /** Given by a technique, not by the archetype. */
  technique?: boolean;
}

/**
 * Skills taken inside a technique (Treinamento Monástico). Only a pick that
 * holds a slot now counts, so a reopened level leaves nothing behind.
 */
function techniqueProficiencies(
  kit: IClassKit,
  sheet: IClassSheet
): ISheetProficiency[] {
  const free = slotLevels(kit, sheet.level, sheet.archetype?.id);
  return sheet.techniques.flatMap((pick) => {
    const at = free.indexOf(pick.slotLevel);
    if (at < 0) return [];
    free.splice(at, 1);
    const power = kit.powers.find((p) => p.id === pick.powerId);
    const set = power && optionSetOf(kit, power);
    const skill =
      set?.grantsSkill && set.options.find((o) => o.id === pick.option)?.name;
    return skill ? [{ skill, origin: power!.name, technique: true }] : [];
  });
}

/** Travels with the grants, so whoever reads the weapons sees it too. */
function restrictionOf(kit: IClassKit): ISheetProficiency[] {
  const restricts = kit.combat?.restrictedWeapons;
  return restricts
    ? [{ origin: kit.name, weapons: { categories: [], restricts } }]
    : [];
}

export const sheetProficiencies = (
  kit: IClassKit,
  sheet: IClassSheet
): ISheetProficiency[] => [
  ...restrictionOf(kit),
  ...archetypeProficiencies(kit, sheet),
  ...techniqueProficiencies(kit, sheet),
];

export function archetypeProficiencies(
  kit: IClassKit,
  sheet: IClassSheet
): ISheetProficiency[] {
  const archetype = kit.archetypes.find((a) => a.id === sheet.archetype?.id);
  if (!archetype || archetype.status === 'reserved') return [];
  const reached = new Set(grantedPowers(kit, sheet).map((p) => p.id));
  return (archetype.proficiencies ?? []).flatMap(({ powerId, ...grant }) =>
    reached.has(powerId) ? [{ ...grant, origin: archetype.name }] : []
  );
}

export const skillGrantOrigins = (
  grants: readonly ISheetProficiency[] | undefined,
  skill: string
): TSkillGrant[] =>
  (grants ?? [])
    .filter((g) => g.skill && fold(g.skill) === fold(skill))
    .map((g) =>
      g.technique ? { source: 'technique', label: g.origin } : g.origin
    );

/** "Operação de canhões · Pirata", for one of the sheet's proficiency lists. */
export const listGrants = (
  grants: readonly ISheetProficiency[] | undefined,
  field: 'weapons' | 'tools'
): string[] =>
  (grants ?? []).flatMap((g) =>
    g.list?.field === field ? [`${g.list.label} · ${g.origin}`] : []
  );

export function weaponMatches(
  match: IKitWeaponMatch,
  weapon: { categoryKey: string; name: string }
): boolean {
  const category = weapon.categoryKey.split(':').pop() ?? '';
  return (
    match.categories.includes(category) ||
    (!!match.named?.categories.includes(category) &&
      new RegExp(`\\b${fold(match.named.word)}`).test(fold(weapon.name)))
  );
}

export function weaponRestricted(
  { restricts }: IKitWeaponMatch,
  weapon: { categoryKey: string; properties: readonly string[] }
): boolean {
  const category = weapon.categoryKey.split(':').pop() ?? '';
  return (
    !!restricts?.categories.includes(category) &&
    restricts.properties.some((name) =>
      weapon.properties.some((p) => fold(p) === fold(name))
    )
  );
}
