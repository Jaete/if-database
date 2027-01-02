/**
 * What each Traço Divino puts on a sheet by itself: only what is permanent,
 * unconditional and has a place there. Curated by hand from the stored texts
 * (which are old and stay as they are); the rest is applied at the table.
 * Derived on every read, never written into the sheet.
 */

import type { ISkillSource } from '../skills';

export interface IDivineGrants {
  /** Flat bonus per sheet skill name. */
  skills?: Readonly<Record<string, number>>;
  /** "Proficiência em X ou Y": the character picks one. */
  choice?: readonly [string, string];
  resistances?: readonly string[];
  /** Swim speed equal to the walking speed. */
  swim?: true;
  /** Reads like a flat bonus but has no number on the sheet. */
  byHand?: string;
}

const DIVINE_GRANTS: Readonly<Record<string, IDivineGrants>> = {
  alexander: {
    byHand:
      '+2 em Intuição e em resistências contra efeitos mentais, ilusões ou compulsões.',
  },
  althyk: { choice: ['História', 'Arcanismo'] },
  chaos: { skills: { Enganação: 2, Intimidação: 2 } },
  cosmos: { skills: { Persuasão: 2, Medicina: 2 } },
  eden: {
    skills: { Persuasão: 2 },
    byHand: '+2 em testes de Constituição.',
  },
  etro: {
    skills: { Percepção: 2 },
    byHand: '+2 em testes de Conhecimento.',
  },
  hades: { resistances: ['Veneno', 'Doenças'] },
  halone: { resistances: ['Frio'] },
  hydaelyn: { skills: { Intuição: 2, Persuasão: 2 } },
  ifrit: { resistances: ['Fogo'] },
  kefka: { skills: { Enganação: 2, Atuação: 2 } },
  llymlaen: { swim: true },
  naldthal: { choice: ['Persuasão', 'Enganação'] },
  nophica: { choice: ['Natureza', 'Sobrevivência'] },
  nymeia: { choice: ['Intuição', 'Arcanismo'] },
  oschon: { choice: ['Sobrevivência', 'Atletismo'] },
  promathia: {
    skills: { Intuição: 2 },
    byHand: '+2 em testes de Constituição.',
  },
  ramuh: { resistances: ['Elétrico'] },
  rhalgr: { choice: ['Intimidação', 'Arcanismo'] },
  shiva: { resistances: ['Frio'] },
  thaliak: { choice: ['História', 'Arcanismo'] },
  zodiark: { byHand: '+2 em testes de Sabedoria.' },
  zomala: { skills: { Percepção: 2 } },
};

export const divineGrantsOf = (slug: string): IDivineGrants =>
  Object.hasOwn(DIVINE_GRANTS, slug) ? DIVINE_GRANTS[slug] : {};

export const DIVINE_SLUGS = Object.keys(DIVINE_GRANTS);

/** What a resolved sheet carries of its deity's trait. */
export interface IDivineSheet extends IDivineGrants {
  slug: string;
  /** The picked side of `choice`. */
  proficiency?: string;
}

export interface IDivinePick {
  deity: string;
  skill: string;
}

/** A pick only counts for the deity it was made for, among its options. */
export const pickedProficiency = (
  slug: string,
  pick: Partial<IDivinePick> | null | undefined
): string | undefined =>
  pick?.deity === slug
    ? divineGrantsOf(slug).choice?.find((skill) => skill === pick.skill)
    : undefined;

export const divineSheetOf = (
  slug: string,
  pick?: Partial<IDivinePick> | null,
  /** The staff set (or removed) the swim speed: their number stands. */
  staffSwim = false
): IDivineSheet => {
  const { swim, ...grants } = divineGrantsOf(slug);
  const proficiency = pickedProficiency(slug, pick);
  return {
    slug,
    ...grants,
    ...(swim && !staffSwim ? { swim } : {}),
    ...(proficiency ? { proficiency } : {}),
  };
};

/**
 * A skill line with the trait on top. The proficiency never stacks into
 * specialization (that part of the texts is situational), and a staff decision
 * on the skill is final.
 */
export function divineSkillNumbers(
  divine: IDivineSheet | undefined,
  name: string,
  current: {
    entry?: { staffOverride?: boolean };
    level: 0 | 1 | 2;
    sources: ISkillSource[];
    total: number | undefined;
    proficiencyBonus: number;
  }
) {
  const { entry, level, sources, total, proficiencyBonus } = current;
  const bonus = divine?.skills?.[name] ?? 0;
  const grants =
    divine?.proficiency === name && level === 0 && !entry?.staffOverride;
  return {
    bonus,
    level: grants ? (1 as const) : level,
    sources: grants ? [{ source: 'deity' }] : sources,
    total:
      total === undefined
        ? undefined
        : total + bonus + (grants ? proficiencyBonus : 0),
  };
}

const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();

/** The trait's resistances the sheet does not already list. */
export const divineResistances = (
  divine: IDivineSheet | undefined,
  stored: readonly string[]
): string[] =>
  (divine?.resistances ?? []).filter(
    (type) => !stored.some((item) => fold(item) === fold(type))
  );

export const divineSwim = (
  divine: IDivineSheet | undefined,
  speed: { walk?: number; swim?: number }
): number | undefined =>
  divine?.swim && speed.walk
    ? Math.max(speed.walk, speed.swim ?? 0)
    : speed.swim;
