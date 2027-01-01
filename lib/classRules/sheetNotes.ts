/**
 * The part of the class 2.0 sheet only its owner and the staff receive: what is
 * still to be picked and, for the staff, what needs their call. Pure; the
 * caller decides who is asking.
 */

import type { IClassKit, IKitChoiceSet } from '../../db/classes/classKit.d';
import { dueChoices } from './choices';
import {
  raceWarnings,
  sizeWarnings,
  techniqueEligibility,
} from './eligibility';
import { optionError, optionSetOf, withinReason } from './options';
import { assignSlots } from './sheetView';
import { isTechnique, openSlots } from './slots';
import type { IClassSheet } from './types';

export type TKitSection = 'tecnicas' | 'habilidades' | 'arquetipo';

export interface IKitNotes {
  /** `setId`: the pending is a level choice. */
  pendings: { to: TKitSection; text: string; setId?: string }[];
  /** Choices still missing, by set id. */
  missing: Record<string, number>;
  /** The one-time retraining of the archetype choice is still there. */
  retrain: boolean;
  /** Staff only. */
  staff?: {
    flags: string[];
    /** Why a filled slot breaks a rule, by slot key. */
    slots: Record<string, string>;
  };
}

export const NO_NOTES: IKitNotes = {
  pendings: [],
  missing: {},
  retrain: false,
};

export function buildKitNotes(
  kit: IClassKit,
  sheet: IClassSheet,
  isStaff: boolean
): IKitNotes {
  const pendings: IKitNotes['pendings'] = [];
  const open = openSlots(kit, sheet).length;
  if (open) {
    pendings.push({
      to: 'tecnicas',
      text: `${open} ${open === 1 ? 'técnica' : 'técnicas'} para escolher`,
    });
  }
  const canChoose =
    !sheet.archetype &&
    kit.archetypeLevel !== undefined &&
    sheet.level >= kit.archetypeLevel;
  if (canChoose) {
    pendings.push({
      to: 'arquetipo',
      text: 'Arquétipo por escolher. A escolha traz tudo o que já teria sido ganho',
    });
  }
  const missing: Record<string, number> = {};
  for (const { set, missing: left } of dueChoices(kit, sheet)) {
    // A reserved set is not there to be picked yet.
    if (!left || set.status === 'reserved') continue;
    missing[set.id] = left;
    pendings.push({
      to: set.archetypeId ? 'arquetipo' : 'habilidades',
      setId: set.id,
      text: `${left === 1 ? 'Falta 1 escolha' : `Faltam ${left} escolhas`} em ${set.name}`,
    });
  }
  const notes: IKitNotes = {
    pendings,
    missing,
    retrain: !sheet.retrainClosed && !sheet.archetype,
  };
  if (!isStaff) return notes;

  const flags: string[] = [];
  const slots: Record<string, string> = {};
  const archetype = kit.archetypes.find((a) => a.id === sheet.archetype?.id);
  if (sheet.archetype && !archetype) {
    flags.push('O arquétipo desta ficha não existe mais na classe.');
  } else if (archetype?.status === 'reserved') {
    flags.push(
      `O arquétipo ${archetype.name} é uma vaga reservada: só a staff o vê.`
    );
  }
  // An archetype kept after the Order changed (Guarda Negro).
  for (const r of archetype?.requires ?? []) {
    if (r.kind !== 'choice' || !r.affinity) continue;
    const order = sheet.choices.find((c) => c.setId === r.set)?.optionId;
    if (order && !r.anyOf?.includes(order)) {
      flags.push(
        `O arquétipo ${archetype!.name} deixou de cumprir o requisito: ${r.text ?? 'afinidade da Ordem'}. Os níveis são mantidos; troque o arquétipo e retreine as técnicas exclusivas pela edição, sem acumular os dois.`
      );
    }
  }
  const race = raceWarnings(kit, sheet);
  if (race.length) {
    flags.push(
      `A raça atual não atende: ${race.join(' ')} Nada foi removido: o caso é seu para avaliar.`
    );
  }
  flags.push(...sizeWarnings(kit, sheet));
  // The staff may keep what the Order (the parent) does not offer; it is told.
  const outside = (set: IKitChoiceSet, optionId: string) => {
    const option = set.options.find((o) => o.id === optionId);
    const reason = option && withinReason(kit, sheet, set, option);
    if (reason) {
      flags.push(`${set.name}: ${option.name.split(' / ')[0]}. ${reason}`);
    }
  };
  for (const { setId, optionId } of sheet.choices) {
    const set = kit.choiceSets.find((s) => s.id === setId);
    if (set) outside(set, optionId);
  }
  assignSlots(kit, sheet).forEach(({ slotLevel, pick }, i) => {
    if (!pick) return;
    const power = kit.powers.find((p) => p.id === pick.powerId);
    if (!power || !isTechnique(power)) {
      flags.push(
        `Uma técnica que saiu da classe (${pick.powerId}) ainda ocupa a vaga do nível ${slotLevel}.`
      );
      return;
    }
    if (power.status === 'reserved') {
      slots[`v${i}`] = `${power.name}: vaga reservada.`;
      flags.push(
        `A vaga do nível ${slotLevel} guarda uma técnica reservada (${power.name}).`
      );
      return;
    }
    const index = sheet.techniques.indexOf(pick);
    const { reasons } = techniqueEligibility(
      kit,
      sheet,
      power,
      slotLevel,
      index,
      true
    );
    const set = optionSetOf(kit, power);
    if (set && pick.option) outside(set, pick.option);
    const option = set
      ? optionError(kit, sheet, set, pick.option, index)
      : null;
    const all = [...reasons, ...(option ? [option] : [])];
    if (!all.length) return;
    slots[`v${i}`] = all.join(' ');
    if (power.origin === 'exclusive' && power.archetypeId !== archetype?.id) {
      flags.push(
        `${power.name}, na vaga do nível ${slotLevel}, é de outro arquétipo.`
      );
    }
  });
  return { ...notes, staff: { flags, slots } };
}
