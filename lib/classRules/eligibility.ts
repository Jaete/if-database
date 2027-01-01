/** Requirements. A locked option is always returned with its reason. */

import type {
  IClassKit,
  IKitArchetype,
  IKitPower,
  IKitRace,
  IKitRequirement,
} from '../../db/classes/classKit.d';
import { originEntries } from '../hybrid/origins';
import {
  isKnownTechniqueSet,
  noneKnownReason,
  heldParent,
  optionStates,
  optionSetOf,
  withinReason,
  replacementOf,
  heldChoices,
  NONE_MASTERED,
} from './options';
import { needsChi } from './raceEnergy';
import { sizeFit } from './size';
import { clampLevel, grantedPowers, isGeneralSlot, isTechnique } from './slots';
import type { IClassSheet, IEligibility, ISheetRace } from './types';

/**
 * The race that counts for requirements. A mixed sheet counts only through its
 * dominant blood (Sangue Forte); with none marked, it counts for nothing.
 */
export function effectiveRace({ race, choice }: ISheetRace): IKitRace | null {
  if (choice?.parents?.length) {
    const dominant = originEntries(choice).find((o) => o.dominant);
    return dominant ? { race: dominant.race, subrace: dominant.subrace } : null;
  }
  return race ? { race, subrace: choice?.subrace } : null;
}

const raceAllowed = (race: ISheetRace, anyOf: IKitRace[]) => {
  const own = effectiveRace(race);
  return (
    !!own &&
    anyOf.some(
      (r) => r.race === own.race && (!r.subrace || r.subrace === own.subrace)
    )
  );
};

interface IContext {
  kit: IClassKit;
  sheet: IClassSheet;
  level: number;
  /** The technique pick being judged, left out of what the sheet owns. */
  ignore?: number;
  /** For what the sheet already holds: a later race change does not undo it. */
  keepRace?: boolean;
}

const nameOfPower = (kit: IClassKit, id: string) =>
  kit.powers.find((p) => p.id === id)?.name ?? id;

const nameOfArchetype = (kit: IClassKit, id: string) =>
  kit.archetypes.find((a) => a.id === id)?.name ?? id;

/** `null` when met. */
function unmet(requirement: IKitRequirement, ctx: IContext): string | null {
  const { kit, sheet, level, ignore } = ctx;
  switch (requirement.kind) {
    case 'race': {
      if (ctx.keepRace) return null;
      if (raceAllowed(sheet.race, requirement.anyOf)) return null;
      const names = requirement.anyOf
        .map((r) => r.subrace ?? r.race)
        .join(' ou ');
      const mixed = sheet.race.choice?.parents?.length
        ? ' (mestiço conta apenas o Sangue Forte)'
        : '';
      return `Requer raça: ${names}${mixed}.`;
    }
    case 'level':
      return level >= requirement.min
        ? null
        : `Requer nível ${requirement.min}.`;
    case 'archetype':
      return sheet.archetype?.id === requirement.id
        ? null
        : `Requer o arquétipo ${nameOfArchetype(kit, requirement.id)}.`;
    case 'power': {
      const owned =
        grantedPowers(kit, sheet, level).some((p) => p.id === requirement.id) ||
        sheet.techniques.some(
          (t, i) =>
            i !== ignore &&
            t.powerId === requirement.id &&
            t.acquiredAtLevel <= level
        );
      return owned ? null : `Requer ${nameOfPower(kit, requirement.id)}.`;
    }
    case 'choice': {
      const set = kit.choiceSets.find((c) => c.id === requirement.set);
      const replacement = replacementOf(kit, sheet, requirement.set);
      if (replacement) {
        return `Requer ${set?.name ?? requirement.set}, substituída por ${replacement.name}.`;
      }
      const picked = [
        ...heldChoices(kit, sheet)
          .filter((c) => c.setId === requirement.set)
          .map((c) => c.optionId),
        ...sheet.techniques.flatMap((t, i) => {
          const power = kit.powers.find((p) => p.id === t.powerId);
          return i !== ignore &&
            t.option &&
            power &&
            optionSetOf(kit, power)?.id === requirement.set
            ? [t.option]
            : [];
        }),
      ];
      // An affinity with no list is a kit loaded without the catalog: locked.
      const anyOf =
        requirement.anyOf ?? (requirement.affinity ? [] : undefined);
      const met = anyOf
        ? anyOf.some((o) => picked.includes(o))
        : picked.length > 0;
      if (met) return null;
      if (requirement.text) return `${requirement.text}.`;
      const options = requirement.anyOf?.map(
        (id) => set?.options.find((o) => o.id === id)?.name ?? id
      );
      return `Requer a escolha de ${set?.name ?? requirement.set}${
        options ? `: ${options.join(' ou ')}` : ''
      }.`;
    }
    case 'size':
      return ctx.keepRace || sizeFit(requirement, sheet.race) !== false
        ? null
        : `${requirement.text.replace(/\.$/, '')}: a raça é de categoria ${sheet.race.size}.`;
    case 'text':
      return null;
  }
}

export const SIZE_UNKNOWN_NOTE =
  'A categoria de tamanho não está definida na ficha racial: a staff valida manualmente.';

function judge(
  requirements: IKitRequirement[],
  ctx: IContext,
  reasons: string[] = []
): IEligibility {
  const notes: string[] = [];
  for (const requirement of requirements) {
    if (requirement.kind === 'text') notes.push(requirement.text);
    if (requirement.kind === 'size') {
      notes.push(requirement.text);
      if (sizeFit(requirement, ctx.sheet.race) === undefined) {
        notes.push(SIZE_UNKNOWN_NOTE);
      }
    }
    const reason = unmet(requirement, ctx);
    if (reason) reasons.push(reason);
  }
  return { eligible: reasons.length === 0, reasons, notes };
}

/**
 * Requirements of an archetype, apart from when it may be chosen. A choice of
 * the archetype itself (the patron) is made on taking it, so it locks nothing.
 */
export function archetypeRequirements(
  kit: IClassKit,
  sheet: IClassSheet,
  archetype: IKitArchetype,
  keepRace?: boolean
): IEligibility {
  const own = (r: IKitRequirement) =>
    r.kind === 'choice' &&
    kit.choiceSets.find((c) => c.id === r.set)?.archetypeId === archetype.id;
  return judge(
    archetype.requires.filter((r) => !own(r)),
    { kit, sheet, level: clampLevel(sheet.level), keepRace }
  );
}

/**
 * Everything an archetype needs to hold on this sheet, chosen or not: its
 * status, the level, its content and its requirements.
 */
export function archetypeStanding(
  kit: IClassKit,
  sheet: IClassSheet,
  archetype: IKitArchetype,
  keepRace?: boolean
): IEligibility {
  const result = archetypeRequirements(kit, sheet, archetype, keepRace);
  const reasons: string[] = [];
  if (archetype.status === 'reserved') reasons.push('Vaga reservada.');
  if (kit.archetypeLevel === undefined) {
    reasons.push('O nível de escolha do arquétipo não está definido.');
  } else if (sheet.level < kit.archetypeLevel) {
    reasons.push(`Disponível a partir do nível ${kit.archetypeLevel}.`);
  }
  // An archetype whose required content has not been written yet (no chronicle
  // for the Guardião das Crônicas) is shown, but cannot be taken.
  for (const set of kit.choiceSets) {
    if (
      set.archetypeId === archetype.id &&
      !set.freeText &&
      set.options.length === 0
    ) {
      reasons.push(`Ainda sem conteúdo cadastrado: ${set.name}.`);
    }
  }
  reasons.push(...result.reasons);
  return { eligible: reasons.length === 0, reasons, notes: result.notes };
}

/**
 * Race requirements the sheet stopped meeting for what it already holds. They
 * only warn: nothing is removed and the sheet stays valid; staff decides.
 */
export function raceWarnings(kit: IClassKit, sheet: IClassSheet): string[] {
  const reasons = (name: string, requires: IKitRequirement[] = []) =>
    judge(
      requires.filter((r) => r.kind === 'race'),
      { kit, sheet, level: clampLevel(sheet.level) }
    ).reasons.map((reason) => `${name}: ${reason}`);
  const archetype = kit.archetypes.find((a) => a.id === sheet.archetype?.id);
  const held = [
    ...grantedPowers(kit, sheet),
    ...sheet.techniques.flatMap(
      (t) => kit.powers.find((p) => p.id === t.powerId) ?? []
    ),
  ];
  return [
    ...new Set([
      ...(archetype ? reasons(archetype.name, archetype.requires) : []),
      ...held.flatMap((p) => reasons(p.name, p.requires)),
    ]),
  ];
}

/**
 * What the staff has to look at on a held archetype: the race no longer fits
 * its size, or states no category. Nothing is removed.
 */
export function sizeWarnings(kit: IClassKit, sheet: IClassSheet): string[] {
  const archetype = kit.archetypes.find((a) => a.id === sheet.archetype?.id);
  return (archetype?.requires ?? []).flatMap((r) => {
    if (r.kind !== 'size') return [];
    const fit = sizeFit(r, sheet.race);
    if (fit) return [];
    return [
      fit === false
        ? `${archetype!.name}: ${r.text.replace(/\.$/, '')}: a raça é de categoria ${sheet.race.size}.`
        : `${archetype!.name}: ${r.text.replace(/\.$/, '')}: categoria de tamanho não definida, valide manualmente.`,
    ];
  });
}

/** May this archetype be chosen now? */
export function archetypeEligibility(
  kit: IClassKit,
  sheet: IClassSheet,
  archetype: IKitArchetype
): IEligibility {
  const { reasons, notes } = archetypeStanding(kit, sheet, archetype);
  const all = sheet.archetype
    ? ['O arquétipo já foi escolhido; não há troca livre.', ...reasons]
    : reasons;
  return { eligible: all.length === 0, reasons: all, notes };
}

/** Every archetype, locked or not. */
export const archetypeOptions = (kit: IClassKit, sheet: IClassSheet) =>
  kit.archetypes.map((archetype) => ({
    archetype,
    ...archetypeEligibility(kit, sheet, archetype),
  }));

/**
 * The level a slot accepts a technique at: its own, except that a slot from
 * before the archetype level also takes the exclusives of exactly that level.
 */
const slotReach = (kit: IClassKit, power: IKitPower, slotLevel: number) =>
  power.origin === 'exclusive' &&
  power.level === kit.archetypeLevel &&
  power.level !== undefined
    ? Math.max(slotLevel, power.level)
    : slotLevel;

/**
 * The level recorded on a technique a retraining puts in a slot: the
 * character's, for one the document lets in by retraining once its own level is
 * reached, when the slot is below it; `otherwise` for any other.
 */
export const retrainedAt = (
  power: IKitPower,
  slotLevel: number,
  level: number,
  otherwise: number
) =>
  power.retrainByLevel &&
  power.level !== undefined &&
  slotLevel < power.level &&
  level >= power.level
    ? level
    : otherwise;

/**
 * May this technique sit in the slot of `slotLevel`? `ignore` is the index in
 * `sheet.techniques` of the pick being replaced or re-validated. `keepRace`
 * skips race requirements, for a pick the sheet already holds. `retraining`
 * judges a swap of the retraining, not a free slot being filled.
 */
export function techniqueEligibility(
  kit: IClassKit,
  sheet: IClassSheet,
  power: IKitPower,
  slotLevel: number,
  ignore?: number,
  keepRace?: boolean,
  retraining?: boolean
): IEligibility {
  // A `retrainByLevel` technique counts the level it was learned at.
  const held = ignore === undefined ? undefined : sheet.techniques[ignore];
  const learned =
    power.retrainByLevel && held?.powerId === power.id
      ? held.acquiredAtLevel
      : retraining
        ? retrainedAt(power, slotLevel, clampLevel(sheet.level), slotLevel)
        : slotLevel;
  const level = Math.max(slotReach(kit, power, slotLevel), learned);
  const reasons: string[] = [];
  if (!isTechnique(power)) {
    reasons.push('Concedida pela classe; não ocupa vaga de técnica.');
  }
  if (power.status === 'reserved') reasons.push('Vaga reservada.');
  if (power.origin !== 'general' && isGeneralSlot(kit, slotLevel)) {
    reasons.push('Esta vaga é só para técnica geral.');
  }
  if (power.level !== undefined && level < power.level) {
    reasons.push(`Requer nível ${power.level}.`);
  }
  const requires = [...(power.requires ?? [])];
  if (
    power.origin === 'exclusive' &&
    power.archetypeId &&
    !requires.some((r) => r.kind === 'archetype')
  ) {
    requires.unshift({ kind: 'archetype', id: power.archetypeId });
  }
  const taken = sheet.techniques.some(
    (t, i) => i !== ignore && t.powerId === power.id
  );
  const set = optionSetOf(kit, power);
  if (taken && !power.repeatable) {
    reasons.push('Já escolhida em outra vaga.');
  } else if (
    set &&
    !set.freeText &&
    optionStates(kit, sheet, set, ignore).every((o) => o.locked)
  ) {
    const parentless =
      set.within && !heldParent(sheet, set)
        ? withinReason(kit, sheet, set, {})
        : undefined;
    reasons.push(
      parentless
        ? parentless
        : isKnownTechniqueSet(set)
          ? noneKnownReason(set)!
          : set.masteredIn
            ? NONE_MASTERED
            : set.options.length
              ? 'Todas as opções já foram escolhidas.'
              : `Ainda sem conteúdo cadastrado: ${set.name}.`
    );
  }
  if (!keepRace && sheet.race.noChi && needsChi(power)) {
    reasons.push('A raça não possui Chi (PC) para pagar o custo.');
  }
  const result = judge(
    requires,
    { kit, sheet, level, ignore, keepRace },
    reasons
  );
  const awaited = awaitedAbilities(kit, sheet, power);
  if (awaited.length) {
    result.notes.push(
      `Pode ser aprendida, mas só é usada com ${awaitedText(awaited)}.`
    );
  }
  return result;
}

/**
 * The abilities a technique waits for: it may be learned, but does nothing until
 * the sheet has one. A technique that upgrades several (`improves`) is usable as
 * soon as any of them is there, so it waits only while all are ahead.
 */
export function awaitedAbilities(
  kit: IClassKit,
  sheet: IClassSheet,
  power: IKitPower
): IKitPower[] {
  if (!isTechnique(power)) return [];
  const level = clampLevel(sheet.level);
  const abilities = (power.improves ?? []).flatMap((id) => {
    const ability = kit.powers.find((p) => p.id === id);
    return ability && !isTechnique(ability) ? [ability] : [];
  });
  const ahead = abilities.filter((p) => (p.level ?? 1) > level);
  return ahead.length === abilities.length ? ahead : [];
}

/** "Dança entre Lâminas (nível 9)". */
export const awaitedText = (abilities: IKitPower[]) =>
  abilities.map((p) => `${p.name} (nível ${p.level})`).join(' e ');

/** The whole repertoire as seen from one slot, locked entries included. */
export const techniqueCatalog = (
  kit: IClassKit,
  sheet: IClassSheet,
  slotLevel: number,
  retraining?: boolean
) =>
  kit.powers.filter(isTechnique).map((power) => {
    const set = optionSetOf(kit, power);
    return {
      power,
      ...techniqueEligibility(
        kit,
        sheet,
        power,
        slotLevel,
        undefined,
        false,
        retraining
      ),
      options: set ? optionStates(kit, sheet, set) : undefined,
      /** Where the options come from, when the level choices share it. */
      optionSet:
        set && !set.freeText ? { id: set.id, name: set.name } : undefined,
      freeText: !!set?.freeText,
    };
  });
