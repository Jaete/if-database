/** Proficiencies the sheet has through its class, archetype and techniques. */

import type {
  IClassKit,
  IKitProficiencyGrant,
  IKitWeaponClause,
  IKitWeaponMatch,
} from '../../db/classes/classKit.d';
import { fold } from '../raceDoc/text';
import type { TSkillGrant } from '../skills';
import { optionSetOf } from './options';
import { grantedPowers, slotLevels } from './slots';
import type { IClassSheet } from './types';
import { isOneHandedMelee } from '../weaponRange';

export interface ISheetProficiency extends Omit<
  IKitProficiencyGrant,
  'powerId'
> {
  /** Class, archetype or technique name. */
  origin: string;
  /** Given by a technique, not by the archetype. */
  technique?: boolean;
  /** Given by the class itself: gives nothing about the archetype away. */
  base?: true;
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

/** Class header rows shown in the sheet's proficiency lists. */
const INFO_LISTS: Record<
  string,
  { field: 'weapons' | 'armor' | 'tools'; prefix?: string }
> = {
  'Proficiências em armas': { field: 'weapons' },
  'Proficiências em armaduras': { field: 'armor' },
  'Proficiências em escudos': { field: 'armor', prefix: 'Escudos: ' },
  Ferramenta: { field: 'tools' },
  Ferramentas: { field: 'tools' },
};

/**
 * What the class itself gives. The lines shown come from the class text; the
 * weapon maths only from the structured rule, which also carries the
 * restriction to whoever reads the weapons.
 */
function baseProficiencies(kit: IClassKit): ISheetProficiency[] {
  const origin = kit.name;
  const clauses = kit.combat?.weaponProficiency?.clauses;
  const restricts = kit.combat?.restrictedWeapons;
  const weapons: ISheetProficiency[] =
    clauses || restricts
      ? [
          {
            origin,
            base: true,
            weapons: {
              categories: [],
              ...(clauses ? { clauses } : {}),
              ...(restricts ? { restricts } : {}),
            },
          },
        ]
      : [];
  const lines = kit.info.flatMap(
    ({ label, value, pending }): ISheetProficiency[] => {
      const list = INFO_LISTS[label];
      const text = value.split(';')[0].trim().replace(/\.$/, '');
      if (!list || pending.length || !text || /^(nenhum|sem )/i.test(text))
        return [];
      return [
        {
          origin,
          base: true,
          list: { field: list.field, label: `${list.prefix ?? ''}${text}` },
        },
      ];
    }
  );
  return [...weapons, ...lines];
}

export const sheetProficiencies = (
  kit: IClassKit,
  sheet: IClassSheet
): ISheetProficiency[] => [
  ...baseProficiencies(kit),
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
  field: 'weapons' | 'armor' | 'tools'
): string[] =>
  (grants ?? []).flatMap((g) =>
    g.list?.field === field ? [`${g.list.label} · ${g.origin}`] : []
  );

interface IWeaponTraits {
  categoryKey: string;
  name: string;
  twoHanded?: boolean;
  properties?: readonly string[];
  /** Catalog columns; "categoria" holds the weapon training. */
  extra?: Readonly<Record<string, unknown>>;
}

/** "Versátil (1d10)" → "versatil". */
const bareProperty = (name: string) => fold(name.replace(/\(.*\)/, '')).trim();

const hasAnyProperty = (
  { properties = [] }: Pick<IWeaponTraits, 'properties'>,
  names: readonly string[]
) =>
  names.some((name) =>
    properties.some((p) => bareProperty(p) === bareProperty(name))
  );

function clauseCovers(
  { training, categories, properties, oneHandedMelee }: IKitWeaponClause,
  weapon: IWeaponTraits,
  category: string
): boolean {
  if (!training && !categories && !properties && !oneHandedMelee) return false;
  const trained = fold(String(weapon.extra?.categoria ?? ''));
  return (
    (!oneHandedMelee || isOneHandedMelee({ ...weapon, training: trained })) &&
    (!training || training.some((t) => fold(t) === trained)) &&
    (!categories || categories.includes(category)) &&
    (!properties || hasAnyProperty(weapon, properties))
  );
}

/** A grant never covers what its own restriction takes away. */
export function weaponMatches(
  match: IKitWeaponMatch,
  weapon: IWeaponTraits
): boolean {
  if (weaponRestricted(match, weapon)) return false;
  const category = weapon.categoryKey.split(':').pop() ?? '';
  return (
    match.categories.includes(category) ||
    (!!match.named?.categories.includes(category) &&
      new RegExp(`\\b${fold(match.named.word)}`).test(fold(weapon.name))) ||
    !!match.clauses?.some((clause) => clauseCovers(clause, weapon, category))
  );
}

export function weaponRestricted(
  { restricts }: IKitWeaponMatch,
  weapon: Pick<IWeaponTraits, 'categoryKey' | 'properties'>
): boolean {
  const category = weapon.categoryKey.split(':').pop() ?? '';
  return (
    !!restricts?.categories.includes(category) &&
    hasAnyProperty(weapon, restricts.properties)
  );
}
