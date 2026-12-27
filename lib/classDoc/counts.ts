import type { IClassKit } from '../../db/classes/classKit.d';
import { activationGroup } from './activation';

/** Numbers the overlay's `expected` is checked against. */
export function countKit(kit: IClassKit): Record<string, number> {
  const open = kit.archetypes.filter((a) => a.status !== 'reserved');
  const reserved = new Set(
    kit.archetypes.filter((a) => a.status === 'reserved').map((a) => a.id)
  );
  const of = (origin: string) => kit.powers.filter((p) => p.origin === origin);
  const pairs = kit.powers
    .flatMap((p) => p.tables ?? [])
    .filter((t) => t.head[0] === 'Par')
    .flatMap((t) => t.rows)
    .filter((row) => row[0].includes(' + '));
  const images = [kit.image, ...kit.archetypes.map((a) => a.image)];
  /** The smallest per-archetype total that differs from the biggest is a bug. */
  const perArchetype = (origin: string) => {
    const totals = open.map(
      (a) => of(origin).filter((p) => p.archetypeId === a.id).length
    );
    return totals.length && Math.min(...totals) === Math.max(...totals)
      ? totals[0]
      : -1;
  };
  const activations: Record<string, number> = {};
  for (const power of kit.powers) {
    const group = `activation:${activationGroup(power)}`;
    activations[group] = (activations[group] ?? 0) + 1;
  }
  return {
    ...activations,
    levels: kit.progression.length,
    techniquePicks: kit.progression.reduce((n, l) => n + l.techniquePicks, 0),
    stances: kit.stances.length,
    archetypes: open.length,
    reservedArchetypes: reserved.size,
    reservedAbilities: kit.powers.filter(
      (p) => p.archetypeId && reserved.has(p.archetypeId)
    ).length,
    archetypeAbilities: of('archetype').length,
    abilitiesPerArchetype: perArchetype('archetype'),
    baseAbilities: of('base').length,
    sharedRules: of('shared').length,
    generalTechniques: of('general').length,
    exclusiveTechniques: of('exclusive').length,
    exclusivesPerArchetype: perArchetype('exclusive'),
    images: images.filter(Boolean).length,
    elementalPairs: pairs.length,
    ...Object.fromEntries(
      kit.choiceSets.map((c) => [`options:${c.id}`, c.options.length])
    ),
  };
}
