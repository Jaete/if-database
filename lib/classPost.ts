/**
 * The text of an ability or a spell as a forum post, in BBCode. Pure. Staff
 * notes are never part of it.
 */
import { circleTitle, spellSchoolText } from '../db/l10n/spells';
import { toBbcode, type IBbcodeTable } from './gameText/bbcode';
import { stripMarks } from './gameText/plain';

const post = (parts: string[]) => parts.filter(Boolean).join('\n\n');

export interface IAbilityPost {
  name: string;
  /** Activation and cost, already written. */
  head?: string;
  summary?: string;
  description?: string;
  tables?: readonly IBbcodeTable[];
  /** Used when there is no description, summary nor table. */
  fallback?: string;
}

export function abilityPost({
  name,
  head,
  summary,
  description,
  tables = [],
  fallback,
}: IAbilityPost): string {
  const title = `[b]${stripMarks(name)}[/b]${head ? ` (${stripMarks(head)})` : ''}`;
  const body = post([
    toBbcode(summary ?? ''),
    toBbcode(description ?? '', tables),
  ]);
  return post([title, body || toBbcode(fallback ?? '')]);
}

export interface ISpellPost {
  name: string;
  circle: number;
  school?: string;
  schools?: readonly string[];
  mpCost?: number | null;
  castingTime?: string;
  range?: string;
  duration?: string;
  summary?: string;
  description?: string;
}

export function spellPost(spell: ISpellPost): string {
  const head = [
    circleTitle(spell.circle),
    spellSchoolText(spell),
    typeof spell.mpCost === 'number' ? `${spell.mpCost} MP` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const facts = (
    [
      ['Tempo de conjuração', spell.castingTime],
      ['Alcance', spell.range],
      ['Duração', spell.duration],
    ] as const
  )
    .filter(([, value]) => value)
    .map(([label, value]) => `[b]${label}:[/b] ${stripMarks(value!)}`)
    .join('\n');
  return post([
    `[b]${stripMarks(spell.name)}[/b] (${head})`,
    facts,
    toBbcode(spell.description || spell.summary || ''),
  ]);
}
