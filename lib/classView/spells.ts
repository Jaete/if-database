/** The class spells as a repertoire list of the class screen. Pure. */

import type {
  IKitActivation,
  IKitCastingRule,
} from '../../db/classes/classKit.d';
import { spellSchools } from '../../db/l10n/spells';
import { circleName, opensAt } from '../classRules/casting';
import { shortText } from '../gameText/plain';
import type { IClassViewList } from './types';

export interface IClassSpellRow {
  _id: unknown;
  name: string;
  slug: string;
  circle: number;
  summary?: string;
  schools?: string[];
  school?: string;
  functions?: string[];
  mpCost?: number | null;
  activations?: IKitActivation[];
  activationMode?: 'or' | 'and';
  activationVariesBy?: string;
  feature?: boolean;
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
    .map((spell) => {
      const { _id, name, slug, circle, summary, mpCost } = spell;
      const { activations, activationMode, activationVariesBy } = spell;
      const schools = spellSchools(spell);
      return {
        id: String(_id),
        name,
        kind: 'item' as const,
        origin: 'list' as const,
        ...(opens[circle] === undefined ? {} : { level: opens[circle] }),
        group: circleName(circle),
        spell: slug,
        ...(summary ? { summary: shortText(summary) } : {}),
        ...(typeof mpCost === 'number' ? { cost: `${mpCost} MP` } : {}),
        ...(schools.length ? { schools } : {}),
        ...(spell.functions?.length ? { functions: spell.functions } : {}),
        ...(activations?.length ? { activations } : {}),
        ...(activationMode ? { activationMode } : {}),
        ...(activationVariesBy ? { activationVariesBy } : {}),
        ...(spell.feature ? { feature: true } : {}),
        description: '',
        tags: [],
        requirements: [],
        tables: [],
        improves: [],
      };
    });
  return { id: 'magias', name: 'Magias', kind: 'magias', linked: true, items };
}
