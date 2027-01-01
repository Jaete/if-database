import Spell from '../db/spells/spells';
import type ISpell from '../db/spells/spell.d';

export interface IGrantedSpellList {
  /** Who grants the spells, for the report. */
  owner: string;
  spells: { name: string; level?: number; spellSlug?: string }[];
}

/**
 * Links each spell to its record by exact name, when the circle agrees. Sets
 * `spellSlug` in place, never writes to `spells`, and returns what needs a look.
 */
export async function linkGrantedSpells(
  lists: IGrantedSpellList[]
): Promise<string[]> {
  const names = lists.flatMap((l) => l.spells.map((s) => s.name));
  const records = await Spell.find({ name: { $in: names } })
    .select('name slug circle status')
    .lean<Pick<ISpell, 'name' | 'slug' | 'circle' | 'status'>[]>();
  const byName = new Map(records.map((r) => [r.name, r]));

  return lists.flatMap(({ owner, spells }) =>
    spells.flatMap((spell) => {
      const found = byName.get(spell.name);
      const where = `${owner}, ${spell.level}º círculo: ${spell.name}`;
      if (!found) return [`${where} (sem registro)`];
      if (found.circle !== spell.level) {
        return [`${where} (registro é de ${found.circle}º círculo)`];
      }
      spell.spellSlug = found.slug;
      return found.status === 'draft' || found.status === 'archived'
        ? [`${where} (vinculada, mas não publicada)`]
        : [];
    })
  );
}
