/** Which option set a technique draws from, and what is already taken. */

import type {
  IClassKit,
  IKitChoiceSet,
  IKitPower,
} from '../../db/classes/classKit.d';
import { FREE_TEXT_MAX } from '../catalogPicks';
import { plainOf } from '../gameText/plain';
import { kindsOf } from '../classView/usage';
import { clampLevel, isTechnique } from './slots';
import type { IClassSheet, IOptionState, ISheetChoice } from './types';

interface IRulesChoiceSet extends IKitChoiceSet {
  /**
   * The option is a technique the sheet already knows; the text says why the
   * technique is locked while none is known.
   */
  fromKnownTechniques?: string;
}

// The document asks for this choice in the text only; the kit has no set for it.
export const KNOWN_BEGINNER =
  /(?:escolha|selecione) uma t[ée]cnica (?:ativa )?iniciante conhecida/i;

/** The same, for a general technique; its set is stored as free text. */
export const KNOWN_GENERAL =
  /(?:escolhe|escolha|selecione)(?: uma)? t[ée]cnica(?: de cavalaria)? geral (?:j[áa] )?conhecida/i;

export const NONE_KNOWN_BEGINNER =
  'Requer uma técnica ativa iniciante já conhecida.';
export const NONE_KNOWN_GENERAL =
  'Requer uma técnica geral que gaste PC já conhecida.';
export const NOT_MASTERED = 'Ainda não dominada.';
export const NONE_MASTERED = 'Requer um tipo de arma já dominado.';

const ANATOMY_NOTE =
  'Depende da anatomia real do personagem; confirmado pelo narrador.';

/** Used by choice, Ativação Condicional included; unclassified ones pass. */
function isVoluntary(power: IKitPower): boolean {
  const kinds = kindsOf({ ...power, actionType: power.type });
  return (
    !kinds.length ||
    kinds.some((k) => !['passive', 'narrative', 'feature'].includes(k))
  );
}

/** Its own cost, before any reduction, is above 0 PC. */
const spendsChi = (power: IKitPower) =>
  power.costs.some(
    ({ resource, amount, text }) =>
      (resource ? resource === 'pc' : /\bPC\b/.test(text)) &&
      (amount ?? parseInt(text.match(/\d+/)?.[0] ?? '1', 10)) > 0
  );

/** Active beginner techniques: general, minimum level 1, paid in PC. */
function knownBeginnerSet(
  kit: IClassKit,
  power: IKitPower
): IRulesChoiceSet | undefined {
  if (!KNOWN_BEGINNER.test(plainOf(power.description))) return undefined;
  return {
    status: power.status,
    pending: [],
    id: power.id,
    name: power.name,
    powerId: power.id,
    fromKnownTechniques: NONE_KNOWN_BEGINNER,
    options: kit.powers
      .filter(
        (p) =>
          p.id !== power.id &&
          p.origin === 'general' &&
          p.status !== 'reserved' &&
          (p.level ?? 1) === 1 &&
          isVoluntary(p) &&
          spendsChi(p)
      )
      .map(({ id, name }) => ({ id, name })),
  };
}

export const asksKnownGeneral = (power: IKitPower) =>
  KNOWN_GENERAL.test(plainOf(power.summary ?? '')) ||
  KNOWN_GENERAL.test(plainOf(power.description));

/** General techniques of any level that are paid in PC. */
function knownGeneralSet(
  kit: IClassKit,
  power: IKitPower,
  stored: IKitChoiceSet
): IRulesChoiceSet | undefined {
  if (!asksKnownGeneral(power)) return undefined;
  return {
    ...stored,
    freeText: false,
    fromKnownTechniques: NONE_KNOWN_GENERAL,
    options: kit.powers
      .filter(
        (p) =>
          p.id !== power.id &&
          isTechnique(p) &&
          p.origin === 'general' &&
          p.status !== 'reserved' &&
          spendsChi(p)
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

export const noneKnownReason = (set: IKitChoiceSet) =>
  (set as IRulesChoiceSet).fromKnownTechniques;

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
  if (own) {
    return (own.freeText && knownGeneralSet(kit, power, own)) || own;
  }
  if (!power.repeatable?.distinctChoice) return knownBeginnerSet(kit, power);
  const ofArchetype = kit.choiceSets.filter(
    (c) => !!power.archetypeId && c.archetypeId === power.archetypeId
  );
  return ofArchetype.length === 1 ? ofArchetype[0] : undefined;
}

/**
 * The level choices of the sheet plus the options an archetype ability teaches
 * without asking. Derived on every read: never stored.
 */
export function heldChoices(
  kit: IClassKit,
  sheet: IClassSheet
): ISheetChoice[] {
  const learned = kit.choiceSets.flatMap((set) => {
    if (
      !set.learnsAllAt ||
      set.archetypeId !== sheet.archetype?.id ||
      clampLevel(sheet.level) < set.learnsAllAt
    ) {
      return [];
    }
    return set.options
      .filter(
        (o) =>
          !sheet.choices.some((c) => c.setId === set.id && c.optionId === o.id)
      )
      .map((o) => ({ setId: set.id, optionId: o.id }));
  });
  return [...sheet.choices, ...learned];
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

/** The option held in the set that `set` lives within. */
export const heldParent = (
  sheet: IClassSheet,
  set: IKitChoiceSet
): string | undefined =>
  sheet.choices.filter((c) => c.setId === set.within).at(-1)?.optionId;

/** Why the parent held does not offer `option`; for sets with `within`. */
export function withinReason(
  kit: IClassKit,
  sheet: IClassSheet,
  set: IKitChoiceSet,
  option: { of?: string[] }
): string | undefined {
  if (!set.within) return undefined;
  const parent = heldParent(sheet, set);
  if (!parent) {
    const name = kit.choiceSets.find((c) => c.id === set.within)?.name;
    return `Escolha antes: ${name ?? set.within}.`;
  }
  return option.of?.includes(parent)
    ? undefined
    : `Não é oferecido por ${set.ofNames?.[parent] ?? parent}.`;
}

/** Options the sets tied by `distinctFrom`, either way, already hold. */
export const takenElsewhere = (
  kit: IClassKit,
  sheet: IClassSheet,
  set: IKitChoiceSet,
  ignore?: number
): string[] =>
  kit.choiceSets
    .filter((c) => c.id === set.distinctFrom || c.distinctFrom === set.id)
    .flatMap((c) => takenOptions(kit, sheet, c.id, ignore));

export function optionStates(
  kit: IClassKit,
  sheet: IClassSheet,
  set: IKitChoiceSet,
  ignore?: number,
  /** The parent is still being chosen on screen: do not judge `within`. */
  anyParent?: boolean
): IOptionState[] {
  const taken = [
    ...takenOptions(kit, sheet, set.id, ignore),
    ...takenElsewhere(kit, sheet, set, ignore),
  ];
  const known = isKnownTechniqueSet(set)
    ? sheet.techniques.flatMap((t, i) => (i === ignore ? [] : [t.powerId]))
    : null;
  const anatomical = kit.powers
    .find((p) => p.id === set.powerId)
    ?.tags.some((tag) => tag.toLowerCase() === 'anatomia');
  const mastered = set.masteredIn
    ? heldChoices(kit, sheet)
        .filter((c) => c.setId === set.masteredIn)
        .map((c) => c.optionId)
    : null;
  return set.options.map((o) => {
    const unmastered = !!mastered && !mastered.includes(o.id);
    const notOffered = anyParent ? undefined : withinReason(kit, sheet, set, o);
    const outside = !!notOffered && !!heldParent(sheet, set);
    const reason = taken.includes(o.id)
      ? 'Já escolhida.'
      : notOffered
        ? notOffered
        : known && !known.includes(o.id)
          ? 'Técnica ainda não conhecida.'
          : unmastered
            ? NOT_MASTERED
            : undefined;
    return {
      ...o,
      locked: !!reason,
      ...(reason ? { reason } : {}),
      ...(outside ? { outside } : {}),
      ...(reason === NOT_MASTERED ? { unlockedBy: set.masteredIn } : {}),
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
