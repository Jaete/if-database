import type { IClassKit, IKitPower } from '../../db/classes/classKit.d';
import type { IDocPending } from './types';

/** How pendings, reviews and the overlay address a power. */
export const targetOf = (power: IKitPower) => power.ref ?? `power:${power.id}`;

/** What the pieces of a kit still have open. */
export function pendingsOf(kit: IClassKit): IDocPending[] {
  const out: IDocPending[] = [];
  const add = (target: string, list: string[]) =>
    out.push(...list.map((text) => ({ target, text })));
  kit.info.forEach((i) => add('classe', i.pending));
  kit.progression.forEach((l) => add(`nivel:${l.level}`, l.pending));
  kit.stances.forEach((s) => add(`stance:${s.id}`, s.pending));
  kit.archetypes.forEach((a) => add(`archetype:${a.id}`, a.pending));
  kit.powers.forEach((p) => add(targetOf(p), p.pending));
  kit.choiceSets.forEach((c) => add(`escolha:${c.id}`, c.pending));
  kit.resources.forEach((r) => add(`recurso:${r.id}`, r.pending));
  return out;
}
