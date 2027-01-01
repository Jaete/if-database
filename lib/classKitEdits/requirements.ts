import type {
  IClassKit,
  IKitArchetype,
  IKitRequirement,
} from '../../db/classes/classKit.d';
import { isOpenToAll } from '../classView/visibility';

/** How one requirement reads; `undefined` when its target is not shown. */
export function requirementText(
  r: IKitRequirement,
  { archetypes, powers, choiceSets }: IClassKit
): string | undefined {
  switch (r.kind) {
    case 'level':
      return `Nível ${r.min}`;
    case 'archetype':
      return archetypes.find((a) => a.id === r.id)?.name;
    case 'power':
      return powers.find((p) => p.id === r.id)?.name;
    case 'size':
    case 'text':
      return r.text;
    case 'choice':
      return r.text ?? choiceSets.find((c) => c.id === r.set)?.name;
    case 'race':
      return r.anyOf.map((x) => x.subrace ?? x.race).join(' ou ');
  }
}

/** The "Requisito" line of an archetype. */
export const archetypeRequirement = (
  a: IKitArchetype,
  kit: IClassKit
): string | undefined =>
  a.availability && !isOpenToAll(a.availability)
    ? a.availability
    : a.requires.flatMap((r) => requirementText(r, kit) ?? []).join('; ') ||
      undefined;
