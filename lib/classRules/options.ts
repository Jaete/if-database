/** Which option set a technique draws from, and what is already taken. */

import type {
  IClassKit,
  IKitChoiceSet,
  IKitPower,
} from '../../db/classDrafts/classKit.d';
import { FREE_TEXT_MAX } from '../catalogPicks';
import { isTechnique } from './slots';
import type { IClassSheet, IOptionState } from './types';

interface IRulesChoiceSet extends IKitChoiceSet {
  /** The option is a technique the sheet already knows. */
  fromKnownTechniques?: true;
}

// The document asks for this choice in the text only; the kit has no set for it.
export const KNOWN_BEGINNER =
  /escolha uma t[ée]cnica ativa iniciante conhecida/i;

const ANATOMY_NOTE =
  'Depende da anatomia real do personagem; confirmado pelo narrador.';

/** Active beginner techniques: general, minimum level 1, not passive. */
function knownBeginnerSet(
  kit: IClassKit,
  power: IKitPower
): IRulesChoiceSet | undefined {
  if (!KNOWN_BEGINNER.test(power.description)) return undefined;
  return {
    status: power.status,
    pending: [],
    id: power.id,
    name: power.name,
    powerId: power.id,
    fromKnownTechniques: true,
    options: kit.powers
      .filter(
        (p) =>
          p.id !== power.id &&
          p.origin === 'general' &&
          p.status !== 'reserved' &&
          (p.level ?? 1) === 1 &&
          !/passiv/i.test(p.type ?? '')
      )
      .map(({ id, name }) => ({ id, name })),
  };
}

/**
 * The set of the sheet's archetype that stands in for the class set `setId`,
 * if there is one.
 */
export const replacementOf = (
  kit: IClassKit,
  sheet: IClassSheet,
  setId: string
): IKitChoiceSet | undefined =>
  kit.choiceSets.find(
    (c) => c.replaces === setId && c.archetypeId === sheet.archetype?.id
  );

export const isKnownTechniqueSet = (set: IKitChoiceSet) =>
  !!(set as IRulesChoiceSet).fromKnownTechniques;

/**
 * The set a technique picks an option from. A repeatable technique that asks for
 * a distinct choice without its own set draws from the only set of its
 * archetype (one more school for the Mestre dos Estilos).
 */
export function optionSetOf(
  kit: IClassKit,
  power: IKitPower
): IKitChoiceSet | undefined {
  if (!isTechnique(power)) return undefined;
  const own = kit.choiceSets.find((c) => c.powerId === power.id);
  if (own) return own;
  if (!power.repeatable?.distinctChoice) return knownBeginnerSet(kit, power);
  const ofArchetype = kit.choiceSets.filter(
    (c) => !!power.archetypeId && c.archetypeId === power.archetypeId
  );
  return ofArchetype.length === 1 ? ofArchetype[0] : undefined;
}

/** Options already held, by level choices and by techniques alike. */
export function takenOptions(
  kit: IClassKit,
  sheet: IClassSheet,
  setId: string,
  ignore?: number
): string[] {
  return [
    ...sheet.choices.filter((c) => c.setId === setId).map((c) => c.optionId),
    ...sheet.techniques.flatMap((t, i) => {
      if (i === ignore || !t.option) return [];
      const power = kit.powers.find((p) => p.id === t.powerId);
      return power && optionSetOf(kit, power)?.id === setId ? [t.option] : [];
    }),
  ];
}

export function optionStates(
  kit: IClassKit,
  sheet: IClassSheet,
  set: IKitChoiceSet,
  ignore?: number
): IOptionState[] {
  const taken = takenOptions(kit, sheet, set.id, ignore);
  const known = isKnownTechniqueSet(set)
    ? sheet.techniques.flatMap((t, i) => (i === ignore ? [] : [t.powerId]))
    : null;
  const anatomical = kit.powers
    .find((p) => p.id === set.powerId)
    ?.tags.some((tag) => tag.toLowerCase() === 'anatomia');
  return set.options.map((o) => {
    const reason = taken.includes(o.id)
      ? 'Já escolhida.'
      : known && !known.includes(o.id)
        ? 'Técnica ainda não conhecida.'
        : undefined;
    return {
      ...o,
      locked: !!reason,
      ...(reason ? { reason } : {}),
      ...(anatomical ? { note: ANATOMY_NOTE } : {}),
    };
  });
}

/** Why a free text cannot be taken as it is; `null` when it can. */
export const freeTextError = (name: string, value: string) =>
  value.trim().length > FREE_TEXT_MAX
    ? `${name}: use no máximo ${FREE_TEXT_MAX} caracteres.`
    : null;

/** `null` when the option may be taken. */
export function optionError(
  kit: IClassKit,
  sheet: IClassSheet,
  set: IKitChoiceSet,
  option: unknown,
  ignore?: number
): string | null {
  if (option !== undefined && typeof option !== 'string') {
    return `Opção inválida em ${set.name}.`;
  }
  const value = option?.trim();
  if (!value) return `Escolha uma opção de ${set.name}.`;
  if (set.freeText) {
    const long = freeTextError(set.name, value);
    if (long) return long;
  } else if (!set.options.some((o) => o.id === value)) {
    return `Opção inexistente em ${set.name}.`;
  }
  const same = (other: string) =>
    other.trim().toLowerCase() === value.toLowerCase();
  if (takenOptions(kit, sheet, set.id, ignore).some(same)) {
    return `Opção já escolhida em ${set.name}; escolha outra.`;
  }
  const locked = optionStates(kit, sheet, set, ignore).find(
    (o) => o.id === value && o.locked
  );
  return locked ? `${set.name}: ${locked.reason}` : null;
}
