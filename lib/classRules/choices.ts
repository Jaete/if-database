/** Technique picks, level-based internal choices and what is still pending. */

import type { IClassKit, IKitChoiceSet } from '../../db/classes/classKit.d';
import {
  archetypeStanding,
  raceWarnings,
  sizeWarnings,
  techniqueCatalog,
  techniqueEligibility,
} from './eligibility';
import {
  freeTextError,
  heldParent,
  optionError,
  optionSetOf,
  optionStates,
  replacementOf,
  takenElsewhere,
  takenOptions,
  withinReason,
} from './options';
import { isTechniquePick, shapeErrors } from './shape';
import {
  clampLevel,
  grantedPowers,
  isTechnique,
  openSlots,
  proficiencyAt,
  slotLevels,
} from './slots';
import type {
  IClassSheet,
  IOptionState,
  ISheetPending,
  TRulesResult,
} from './types';

export interface IDueChoice {
  set: IKitChoiceSet;
  due: number;
  chosen: string[];
  missing: number;
  options: IOptionState[];
  /** For a set with `within`: what the screen narrows the options by. */
  within?: IChoiceParent;
}

export interface IChoiceParent {
  setId: string;
  name: string;
  held?: string;
  names: Record<string, string>;
}

function dueCount(
  kit: IClassKit,
  sheet: IClassSheet,
  set: IKitChoiceSet
): number {
  if (set.archetypeId && set.archetypeId !== sheet.archetype?.id) return 0;
  if (replacementOf(kit, sheet, set.id)) return 0;
  const power = set.powerId
    ? kit.powers.find((p) => p.id === set.powerId)
    : undefined;
  // A set picked by a technique is answered in the pick itself.
  const byTechnique = !!power && isTechnique(power);
  if (byTechnique) return 0;
  if (power && !grantedPowers(kit, sheet).some((p) => p.id === power.id)) {
    return 0;
  }
  if (set.picks) {
    return set.picks
      .filter((p) => p.level <= clampLevel(sheet.level))
      .reduce((sum, p) => sum + p.count, 0);
  }
  // Only the proficiency formula is known; any other one is not enforced.
  if (set.picksFormula === 'proficiência') {
    return proficiencyAt(kit, sheet.level) ?? 0;
  }
  return 0;
}

/**
 * Internal choices the level asks for, answered or not. `due` never exceeds what
 * can still be taken: an exhausted set must not keep a level open. A set within
 * another is only due once the parent is held; `waiting` also lists it while the
 * parent is pending, for screens that pick both at once.
 */
export const dueChoices = (
  kit: IClassKit,
  sheet: IClassSheet,
  waiting?: boolean
): IDueChoice[] =>
  kit.choiceSets.flatMap((set) => {
    let due = dueCount(kit, sheet, set);
    if (!due || (!set.freeText && set.options.length === 0)) return [];
    const parentSet = set.within
      ? kit.choiceSets.find((c) => c.id === set.within)
      : undefined;
    const held = parentSet && heldParent(sheet, set);
    const pendingParent =
      !!parentSet && !held && dueCount(kit, sheet, parentSet) > 0;
    if (set.within && !held && !(waiting && pendingParent)) return [];
    const chosen = sheet.choices
      .filter((c) => c.setId === set.id)
      .map((c) => c.optionId);
    if (!set.freeText && !pendingParent) {
      const taken = [
        ...takenOptions(kit, sheet, set.id),
        ...takenElsewhere(kit, sheet, set),
      ];
      const free = set.options.filter(
        (o) => !taken.includes(o.id) && !withinReason(kit, sheet, set, o)
      ).length;
      due = Math.min(due, chosen.length + free);
    }
    if (!due) return [];
    return [
      {
        set,
        due,
        chosen,
        missing: Math.max(0, due - chosen.length),
        options: optionStates(kit, sheet, set, undefined, pendingParent).map(
          (o, i) => (set.within ? { ...o, of: set.options[i].of ?? [] } : o)
        ),
        ...(parentSet
          ? {
              within: {
                setId: parentSet.id,
                name: parentSet.name,
                ...(held ? { held } : {}),
                names: set.ofNames ?? {},
              },
            }
          : {}),
      },
    ];
  });

/**
 * Every level choice, for the staff edit: it may draft another parent, so the
 * sets `within` are listed whatever the stored one offers.
 */
export function staffChoices(kit: IClassKit, sheet: IClassSheet): IDueChoice[] {
  const parents = new Set(kit.choiceSets.flatMap((s) => s.within ?? []));
  return dueChoices(
    kit,
    { ...sheet, choices: sheet.choices.filter((c) => !parents.has(c.setId)) },
    true
  );
}

export function pickChoice(
  kit: IClassKit,
  sheet: IClassSheet,
  setId: string,
  optionId: string
): TRulesResult {
  if (typeof optionId !== 'string') {
    return { ok: false, errors: ['Opção inválida.'] };
  }
  const entry = dueChoices(kit, sheet).find((c) => c.set.id === setId);
  if (!entry?.missing) {
    return { ok: false, errors: ['Não há escolha pendente deste tipo.'] };
  }
  const error = optionError(kit, sheet, entry.set, optionId);
  if (error) return { ok: false, errors: [error] };
  return {
    ok: true,
    sheet: {
      ...sheet,
      choices: [...sheet.choices, { setId, optionId: optionId.trim() }],
    },
  };
}

/** Why the technique at `index` does not hold; empty when it does. */
export function techniqueErrors(
  kit: IClassKit,
  sheet: IClassSheet,
  index: number,
  keepRace?: boolean
): string[] {
  const pick = sheet.techniques[index];
  const power = kit.powers.find((p) => p.id === pick.powerId);
  if (!power) return ['Técnica inexistente nesta classe.'];
  const { reasons } = techniqueEligibility(
    kit,
    sheet,
    power,
    pick.slotLevel,
    index,
    keepRace
  );
  const set = optionSetOf(kit, power);
  const option = set
    ? optionError(kit, sheet, set, pick.option, index)
    : pick.option
      ? 'Esta técnica não tem opção a escolher.'
      : null;
  return [...reasons, ...(option ? [option] : [])].map(
    (reason) => `${power.name}: ${reason}`
  );
}

/** Picks without a slot at their level, or learned above the sheet's. */
export function slotErrors(kit: IClassKit, sheet: IClassSheet): string[] {
  const free = slotLevels(kit, sheet.level, sheet.archetype?.id);
  const errors: string[] = [];
  for (const pick of sheet.techniques) {
    const i = free.indexOf(pick.slotLevel);
    if (i < 0)
      errors.push(`Não há vaga de técnica no nível ${pick.slotLevel}.`);
    else free.splice(i, 1);
    if (pick.acquiredAtLevel > clampLevel(sheet.level)) {
      errors.push('Técnica registrada acima do nível da ficha.');
    }
  }
  return errors;
}

/** Slots and requirements of every pick of a well-formed sheet. */
export const validateTechniques = (
  kit: IClassKit,
  sheet: IClassSheet
): string[] => [
  ...new Set([
    ...slotErrors(kit, sheet),
    ...sheet.techniques.flatMap((_, i) => techniqueErrors(kit, sheet, i, true)),
  ]),
];

/** Fills one empty slot; the pick is judged by the slot's level. */
export function pickTechnique(
  kit: IClassKit,
  sheet: IClassSheet,
  pick: { slotLevel: number; powerId: string; option?: string }
): TRulesResult {
  if (!isTechniquePick(pick)) {
    return { ok: false, errors: ['Escolha de técnica inválida.'] };
  }
  if (!openSlots(kit, sheet).includes(pick.slotLevel)) {
    return {
      ok: false,
      errors: [`Não há vaga de técnica livre no nível ${pick.slotLevel}.`],
    };
  }
  const next: IClassSheet = {
    ...sheet,
    techniques: [
      ...sheet.techniques,
      {
        slotLevel: pick.slotLevel,
        powerId: pick.powerId,
        ...(pick.option ? { option: pick.option.trim() } : {}),
        acquiredAtLevel: pick.slotLevel,
      },
    ],
  };
  const errors = techniqueErrors(kit, next, sheet.techniques.length);
  return errors.length ? { ok: false, errors } : { ok: true, sheet: next };
}

/**
 * What is still to be decided. A level is not closed with a technique or
 * internal choice open; only the archetype may be deferred.
 */
export function sheetPendings(
  kit: IClassKit,
  sheet: IClassSheet
): ISheetPending[] {
  const out: ISheetPending[] = openSlots(kit, sheet).map((slotLevel) => ({
    kind: 'technique',
    // Without Chi the repertoire may run out: an unfillable slot stays open.
    blocking:
      !sheet.race.noChi ||
      techniqueCatalog(kit, sheet, slotLevel).some((t) => t.eligible),
    slotLevel,
    message: `Escolha a técnica do nível ${slotLevel}.`,
  }));
  for (const { set, missing } of dueChoices(kit, sheet)) {
    if (!missing) continue;
    out.push({
      kind: 'choice',
      blocking: true,
      setId: set.id,
      missing,
      message: `${set.name}: falta escolher ${missing}.`,
    });
  }
  if (
    !sheet.archetype &&
    kit.archetypeLevel !== undefined &&
    sheet.level >= kit.archetypeLevel
  ) {
    out.push({
      kind: 'archetype',
      blocking: false,
      message: 'Arquétipo disponível; a escolha pode ser adiada.',
    });
  }
  return out;
}

export const canCloseLevel = (kit: IClassKit, sheet: IClassSheet) =>
  !sheetPendings(kit, sheet).some((p) => p.blocking);

function archetypeErrors(kit: IClassKit, sheet: IClassSheet): string[] {
  if (!sheet.archetype) return [];
  const { id, chosenAtLevel } = sheet.archetype;
  const archetype = kit.archetypes.find((a) => a.id === id);
  if (!archetype) return ['O arquétipo da ficha não existe mais nesta classe.'];
  const reasons = [...archetypeStanding(kit, sheet, archetype, true).reasons];
  if (
    chosenAtLevel > sheet.level ||
    chosenAtLevel < (kit.archetypeLevel ?? chosenAtLevel)
  ) {
    reasons.push('Nível registrado na escolha do arquétipo é inválido.');
  }
  return reasons.map((reason) => `${archetype.name}: ${reason}`);
}

/** The level choices stored on the sheet, one by one and against the quota. */
function choiceErrors(kit: IClassKit, sheet: IClassSheet): string[] {
  const errors: string[] = [];
  const seen = new Map<string, string[]>();
  for (const { setId, optionId } of sheet.choices) {
    const set = kit.choiceSets.find((c) => c.id === setId);
    if (!set) {
      errors.push('Escolha de um conjunto que não existe nesta classe.');
      continue;
    }
    // Kept on record while the archetype's own set stands in for it.
    if (replacementOf(kit, sheet, setId)) continue;
    const fail = (reason: string) => errors.push(`${set.name}: ${reason}`);
    const value = optionId.trim().toLowerCase();
    const before = seen.get(setId) ?? [];
    if (before.includes(value)) fail('opção repetida.');
    seen.set(setId, [...before, value]);

    const chosenWithin = set.options.find((o) => o.id === optionId);
    const notOffered =
      chosenWithin && withinReason(kit, sheet, set, chosenWithin);
    if (notOffered) fail(notOffered);

    if (set.freeText) {
      if (!value) fail('texto vazio.');
      const long = freeTextError(set.name, optionId);
      if (long) errors.push(long);
    } else if (!set.options.some((o) => o.id === optionId)) {
      fail('opção inexistente.');
    }

    const power = kit.powers.find((p) => p.id === set.powerId);
    if (set.archetypeId && set.archetypeId !== sheet.archetype?.id) {
      fail('é de um arquétipo não escolhido.');
    } else if (power && isTechnique(power)) {
      fail('a escolha é feita na própria técnica.');
    } else if (before.length + 1 > dueCount(kit, sheet, set)) {
      fail('há escolhas acima da cota do nível.');
    }
  }
  return errors;
}

/**
 * Everything that does not hold on the sheet: shape, archetype, level choices
 * and techniques. Empty when the sheet is valid. Pending choices are not errors
 * (see `sheetPendings`), nor is a race requirement the sheet stopped meeting
 * (see `sheetWarnings`): new picks are gated by `chooseArchetype`,
 * `pickTechnique` and `retrain`.
 */
export function validateSheet(kit: IClassKit, sheet: IClassSheet): string[] {
  const shape = shapeErrors(sheet);
  if (shape.length) return shape;
  return [
    ...new Set([
      ...archetypeErrors(kit, sheet),
      ...choiceErrors(kit, sheet),
      ...validateTechniques(kit, sheet),
    ]),
  ];
}

/**
 * What to show on a stored sheet: its errors plus the race requirements it
 * stopped meeting. Nothing is removed.
 */
export function sheetWarnings(kit: IClassKit, sheet: IClassSheet): string[] {
  const errors = validateSheet(kit, sheet);
  return shapeErrors(sheet).length
    ? errors
    : [
        ...new Set([
          ...errors,
          ...raceWarnings(kit, sheet),
          ...sizeWarnings(kit, sheet),
        ]),
      ];
}
