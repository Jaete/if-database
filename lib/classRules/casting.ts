/** Circle rules of a class 2.0 archetype that casts. Pure. */

import type { IKitCastingRule } from '../../db/classDrafts/classKit.d';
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

export const circleName = (circle: number) =>
  circle === 0 ? 'Truques' : `${circle}º Círculo`;

export interface ICastingLimits {
  level: number;
  opensAt: number[];
  only?: 'protection';
}

export const isCircleOpen = (circle: number, limits: ICastingLimits) =>
  circle < limits.opensAt.length && limits.level >= limits.opensAt[circle];

/**
 * Why the rules refuse a spell; empty when they allow it. A spell written by
 * hand has no classification: pass `protection: true` to judge its circle only.
 */
export function whyNotLearn(
  spell: { circle: number; protection?: boolean },
  limits: ICastingLimits
): string {
  if (limits.only === 'protection' && !spell.protection) {
    return 'Não é magia de Proteção.';
  }
  if (isCircleOpen(spell.circle, limits)) return '';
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
