/** The class spells as a repertoire list of the class screen. Pure. */

import type { IKitCastingRule } from '../../db/classes/classKit.d';
import { circleName, opensAt } from '../classRules/casting';
import type { IClassViewList } from './types';

export interface IClassSpellRow {
  _id: unknown;
  name: string;
  slug: string;
  circle: number;
  summary?: string;
}

/**
 * The list of the grimoire spells linked to a class, by circle then name; null
 * when there are none. Rows carry no description: the screen opens the spell.
 */
export function spellListOf(
  spells: readonly IClassSpellRow[],
  casting?: Pick<IKitCastingRule, 'circles'>
): IClassViewList | null {
  if (!spells.length) return null;
  const opens = casting ? opensAt(casting) : [];
  const items = [...spells]
    .sort(
      (a, b) => a.circle - b.circle || a.name.localeCompare(b.name, 'pt-BR')
    )
    .map(({ _id, name, slug, circle, summary }) => ({
      id: String(_id),
      name,
      kind: 'item' as const,
      origin: 'list' as const,
      ...(opens[circle] === undefined ? {} : { level: opens[circle] }),
      group: circleName(circle),
      spell: slug,
      ...(summary ? { summary } : {}),
      description: '',
      tags: [],
      requirements: [],
      tables: [],
      improves: [],
    }));
  return { id: 'magias', name: 'Magias', kind: 'magias', linked: true, items };
}
