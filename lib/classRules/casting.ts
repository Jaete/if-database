/** Circle and repertoire rules of a class 2.0 that casts. Pure. */

import type { IClassKit, IKitCastingRule } from '../../db/classes/classKit.d';
import { attributeKeyOf, spellSaveDC, type AttributeKey } from '../stats';

/** By circle (index 0 = cantrips), the level it opens at. */
export function opensAt(rule: Pick<IKitCastingRule, 'circles'>): number[] {
  const top = Math.max(-1, ...rule.circles.map((c) => c.maxCircle));
  return Array.from({ length: top + 1 }, (_, circle) =>
    Math.min(
      ...rule.circles
        .filter((c) => c.maxCircle >= circle)
        .map((c) => c.fromLevel)
    )
  );
}

/** The archetype's casting, else the class's. */
export const castingRuleOf = (
  kit: Pick<IClassKit, 'archetypes' | 'casting'> | undefined,
  archetypeSlug: string | null | undefined
): IKitCastingRule | undefined =>
  kit?.archetypes.find((a) => a.id === archetypeSlug && a.status !== 'reserved')
    ?.casting ?? kit?.casting;

/** Most spells a sheet may know: circle 0, the circles above and both. */
export interface IKnownBudget {
  cantrips: number;
  spells: number;
  total: number;
}

export function knownBudget(
  rule: Pick<IKitCastingRule, 'known'>,
  level: number,
  modifier: number
): IKnownBudget | undefined {
  const { known } = rule;
  if (!known) return undefined;
  const later = known.perLevel * Math.max(0, level - 1);
  const first = Math.max(1, known.spells + modifier);
  return {
    cantrips: known.cantrips + later,
    spells: first + later,
    total: known.cantrips + first + later,
  };
}

/** Why one more spell of `circle` does not fit beside the `held` circles. */
export function whyNoRoom(
  circle: number,
  held: readonly number[],
  budget: IKnownBudget
): string {
  if (held.length >= budget.total) {
    return `Limite de magias conhecidas atingido (${budget.total}).`;
  }
  const cantrips = held.filter((c) => c === 0).length;
  if (circle === 0) {
    return cantrips >= budget.cantrips
      ? `Limite de truques atingido (${budget.cantrips}).`
      : '';
  }
  return held.length - cantrips >= budget.spells
    ? `Limite de magias de 1º círculo ou acima atingido (${budget.spells}).`
    : '';
}

export const circleName = (circle: number) =>
  circle === 0 ? 'Truques' : `${circle}º Círculo`;

export interface ICastingLimits {
  level: number;
  opensAt: number[];
  only?: 'protection';
  /** Only spells linked to this class. */
  classId?: string;
  /** With `classId`: spells open to this archetype alone are on the list too. */
  archetype?: ISpellArchetype;
  /** With `classId`: spell slugs also authorized, with their origins. */
  granted?: Record<string, string[]>;
  budget?: IKnownBudget;
  /** Circles of the spells already known, for `budget`. */
  held?: number[];
}

export interface ISpellArchetype {
  classSlug: string;
  archetypeId: string;
}

/** What of a catalog spell says who may learn it. */
export interface IListedSpell {
  slug?: string;
  classIds?: unknown[];
  access?: { classSlug: string; archetypeId?: string | null }[];
}

/** Who authorizes the spell beyond the class list, if anyone. */
export const grantOrigins = (
  { slug }: Pick<IListedSpell, 'slug'>,
  { granted }: Pick<ICastingLimits, 'granted'>
): string[] =>
  slug && granted && Object.hasOwn(granted, slug) ? granted[slug] : [];

/** Linked to the class, opened to the archetype alone, or authorized. */
export const isOnClassList = (
  spell: IListedSpell,
  {
    classId,
    archetype,
    granted,
  }: Pick<ICastingLimits, 'classId' | 'archetype' | 'granted'>
) =>
  !classId ||
  (spell.classIds ?? []).map(String).includes(classId) ||
  grantOrigins(spell, { granted }).length > 0 ||
  (!!archetype &&
    !!spell.access?.some(
      (a) =>
        a.classSlug === archetype.classSlug &&
        a.archetypeId === archetype.archetypeId
    ));

export const isCircleOpen = (circle: number, limits: ICastingLimits) =>
  circle < limits.opensAt.length && limits.level >= limits.opensAt[circle];

/**
 * Why the rules refuse a spell; empty when they allow it. A spell written by
 * hand has no classification: pass `protection` and `byHand` to judge its
 * circle and the room for it only.
 */
export function whyNotLearn(
  spell: IListedSpell & {
    circle: number;
    protection?: boolean;
    byHand?: boolean;
  },
  limits: ICastingLimits
): string {
  if (limits.only === 'protection' && !spell.protection) {
    return 'Não é magia de Proteção.';
  }
  if (!spell.byHand && !isOnClassList(spell, limits)) {
    return 'Não está na lista da classe.';
  }
  if (isCircleOpen(spell.circle, limits)) {
    return limits.budget
      ? whyNoRoom(spell.circle, limits.held ?? [], limits.budget)
      : '';
  }
  const at = limits.opensAt[spell.circle];
  return at === undefined
    ? `O ${circleName(spell.circle).toLowerCase()} não abre neste arquétipo.`
    : spell.circle === 0
      ? `Os truques abrem no nível ${at}.`
      : `O ${spell.circle}º círculo abre no nível ${at}.`;
}

export interface ICastingSource {
  attribute: AttributeKey;
  modifier?: number;
  proficiency?: number;
}

/** Staff overrides stored on the sheet. */
export interface ICastingOverride {
  castAbility?: string | null;
  castDC?: number | null;
  castAttack?: number | null;
}

/** DC and magic attack: the staff's numbers win over the derived ones. */
export function castingNumbersOf(
  source: ICastingSource,
  stored: ICastingOverride | undefined,
  modifierFor: (key: AttributeKey) => number | undefined
) {
  const key =
    attributeKeyOf(String(stored?.castAbility ?? '')) ?? source.attribute;
  const modifier =
    modifierFor(key) ??
    (key === source.attribute ? source.modifier : undefined);
  const { proficiency } = source;
  const ready = modifier !== undefined && proficiency !== undefined;
  const has = (n: unknown): n is number => typeof n === 'number';
  return {
    key,
    modifier,
    proficiency,
    dc: has(stored?.castDC)
      ? stored.castDC
      : ready
        ? spellSaveDC(modifier, proficiency)
        : undefined,
    attack: has(stored?.castAttack)
      ? stored.castAttack
      : ready
        ? proficiency + modifier
        : undefined,
  };
}
