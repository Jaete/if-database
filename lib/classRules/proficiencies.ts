/** Proficiencies the sheet has through its archetype, right now. */

import type {
  IClassKit,
  IKitProficiencyGrant,
  IKitWeaponMatch,
} from '../../db/classDrafts/classKit.d';
import { fold } from '../raceDoc/text';
import { grantedPowers } from './slots';
import type { IClassSheet } from './types';

export interface ISheetProficiency extends Omit<
  IKitProficiencyGrant,
  'powerId'
> {
  /** Archetype name. */
  origin: string;
}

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
): string[] =>
  (grants ?? [])
    .filter((g) => g.skill && fold(g.skill) === fold(skill))
    .map((g) => g.origin);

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
