/** Choosing the archetype and the one-time retraining that comes with it. */

import type { IClassKit } from '../../db/classDrafts/classKit.d';
import { slotErrors, techniqueErrors } from './choices';
import {
  archetypeEligibility,
  retrainedAt,
  techniqueEligibility,
} from './eligibility';
import { isTechniquePick } from './shape';
import { clampLevel } from './slots';
import type { IClassSheet, ISheetTechnique, TRulesResult } from './types';

export type TRetrainPick = Pick<
  ISheetTechnique,
  'slotLevel' | 'powerId' | 'option'
>;

/** The same learned technique, whichever slot it sits in. */
const sameTechnique = (a: TRetrainPick, b: TRetrainPick) =>
  a.powerId === b.powerId && (a.option ?? '') === (b.option?.trim() ?? '');

/**
 * The full technique list after retraining, over the same slots. Works once,
 * with the archetype already set; `chooseArchetype` is the normal way in and
 * closes the window even when nothing is changed: it is free, optional and
 * offered only then.
 *
 * Each slot keeps its level for what it accepts (see `techniqueEligibility`),
 * except for a power marked `retrainByLevel` (see `retrainedAt`).
 */
export function retrain(
  kit: IClassKit,
  sheet: IClassSheet,
  picks: TRetrainPick[]
): TRulesResult {
  if (!sheet.archetype) {
    return {
      ok: false,
      errors: ['O retreinamento só ocorre na escolha do arquétipo.'],
    };
  }
  if (sheet.retrainClosed) {
    return {
      ok: false,
      errors: ['O retreinamento único desta ficha não está mais disponível.'],
    };
  }
  if (!Array.isArray(picks) || !Array.from(picks).every(isTechniquePick)) {
    return { ok: false, errors: ['Lista de retreinamento inválida.'] };
  }
  const slots = (list: TRetrainPick[]) =>
    list
      .map((t) => t.slotLevel)
      .sort((a, b) => a - b)
      .join();
  if (slots(picks) !== slots(sheet.techniques)) {
    return {
      ok: false,
      errors: ['O retreinamento mantém as mesmas vagas de técnica.'],
    };
  }
  // A technique that stays keeps when it was learned, even in a later slot, so
  // what depends on it still holds. Same-slot matches are claimed first.
  const old = [...sheet.techniques];
  const claim = (match: (t: ISheetTechnique) => boolean) => {
    const i = old.findIndex(match);
    return i < 0 ? undefined : old.splice(i, 1)[0];
  };
  const stayed = picks.map((pick) =>
    claim((t) => t.slotLevel === pick.slotLevel && sameTechnique(t, pick))
  );
  const added: number[] = [];
  const powerOf = (pick: TRetrainPick) =>
    kit.powers.find((p) => p.id === pick.powerId);
  const learnedAt = (pick: TRetrainPick, otherwise: number) => {
    const power = powerOf(pick);
    return power
      ? retrainedAt(power, pick.slotLevel, clampLevel(sheet.level), otherwise)
      : otherwise;
  };
  const techniques = picks.map((pick, i): ISheetTechnique => {
    const kept = stayed[i];
    // Learned by the character level: staying put does not move it to the slot.
    if (kept && powerOf(pick)?.retrainByLevel) {
      return { ...kept, slotLevel: pick.slotLevel };
    }
    const known = kept ?? claim((t) => sameTechnique(t, pick));
    if (known) {
      return {
        ...known,
        slotLevel: pick.slotLevel,
        acquiredAtLevel: learnedAt(
          pick,
          Math.min(known.acquiredAtLevel, pick.slotLevel)
        ),
      };
    }
    added.push(i);
    return {
      slotLevel: pick.slotLevel,
      powerId: pick.powerId,
      ...(pick.option ? { option: pick.option.trim() } : {}),
      acquiredAtLevel: learnedAt(pick, pick.slotLevel),
    };
  });
  const next: IClassSheet = { ...sheet, techniques, retrainClosed: true };
  // What stayed in its slot is not chosen again: only what the retraining
  // breaks counts against it, so a placement by the staff does not block.
  const fresh = (now: string[], before: string[]) =>
    now.filter((error) => !before.includes(error));
  const errors = [
    ...new Set([
      ...fresh(slotErrors(kit, next), slotErrors(kit, sheet)),
      ...techniques.flatMap((_, i) => {
        const found = techniqueErrors(kit, next, i, true);
        const kept = stayed[i];
        if (!kept) return found;
        const at = sheet.techniques.indexOf(kept);
        return fresh(found, techniqueErrors(kit, sheet, at, true));
      }),
    ]),
  ];
  // Race is forgiven for what is held; a new pick must meet it.
  for (const i of added) {
    const { powerId, slotLevel } = techniques[i];
    const power = kit.powers.find((p) => p.id === powerId);
    if (!power) continue;
    const { reasons } = techniqueEligibility(kit, next, power, slotLevel, i);
    errors.push(
      ...reasons
        .map((reason) => `${power.name}: ${reason}`)
        .filter((error) => !errors.includes(error))
    );
  }
  return errors.length ? { ok: false, errors } : { ok: true, sheet: next };
}

/**
 * Takes the archetype, with the optional retraining, as one operation: either
 * both hold or nothing changes.
 */
export function chooseArchetype(
  kit: IClassKit,
  sheet: IClassSheet,
  archetypeId: string,
  options: { retrain?: TRetrainPick[] } = {}
): TRulesResult {
  const archetype = kit.archetypes.find((a) => a.id === archetypeId);
  if (!archetype) {
    return { ok: false, errors: ['Arquétipo inexistente nesta classe.'] };
  }
  const { eligible, reasons } = archetypeEligibility(kit, sheet, archetype);
  if (!eligible) return { ok: false, errors: reasons };
  const chosen: IClassSheet = {
    ...sheet,
    archetype: { id: archetypeId, chosenAtLevel: clampLevel(sheet.level) },
  };
  if (options?.retrain !== undefined) {
    return retrain(kit, chosen, options.retrain);
  }
  return { ok: true, sheet: { ...chosen, retrainClosed: true } };
}
