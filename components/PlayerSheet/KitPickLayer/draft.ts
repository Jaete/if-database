/** The staff draft of `classPicks`: rebuilt by slot, as the sheet reads it. */

import type { IClassPicks } from '@/db/players/player.d';
import type { IDroppedPick } from '@/lib/kitDraft';

export type TTechniquePick = NonNullable<IClassPicks['techniques']>[number];

/** What the screens read back from the draft; the server ignores these. */
export interface IKitStaffDraft extends IClassPicks {
  /** Name of each changed slot, by slot key (`v0`...). */
  preview?: Record<string, string>;
  archetypeName?: string;
  /** Why a locked option was used; goes to the audit. */
  reason?: string;
  /** What left when the Order changed, to be told before saving. */
  dropped?: IDroppedPick[];
}

/** Names what left with the Order and was not picked again. */
export function droppedNotice(draft: IKitStaffDraft | undefined) {
  const back = new Set([
    ...(draft?.choices ?? []).map((c) => c.optionId),
    ...(draft?.techniques ?? []).map((t) => t.option),
  ]);
  const names = (draft?.dropped ?? [])
    .filter((d) => !back.has(d.id))
    .map((d) => d.name);
  return names.length
    ? `Saíram com a troca de Ordem: ${[...new Set(names)].join(', ')}. Nada muda até salvar a ficha.`
    : '';
}

/** The stored pick of each slot, in the order of `slots` (see `assignSlots`). */
export function bySlot(
  slots: readonly number[],
  techniques: readonly TTechniquePick[]
): (TTechniquePick | undefined)[] {
  const left = [...techniques];
  return slots.map((slot) => {
    const at = left.findIndex((t) => t.slotLevel === slot);
    return at < 0 ? undefined : left.splice(at, 1)[0];
  });
}

/** Keeps the picks no slot reaches: they are not this edit's to drop. */
export function replaceAt(
  slots: readonly number[],
  techniques: readonly TTechniquePick[],
  index: number,
  pick: TTechniquePick | undefined
): TTechniquePick[] {
  const placed = bySlot(slots, techniques);
  const rest = techniques.filter((t) => !placed.includes(t));
  placed[index] = pick;
  return [...placed.filter((t): t is TTechniquePick => !!t), ...rest];
}

export const addReason = (before: string | undefined, next: string) =>
  [before, next].filter(Boolean).join('; ') || undefined;
