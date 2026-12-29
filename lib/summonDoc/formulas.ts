/**
 * A formula written in Portuguese to the language of `lib/summon/formula`.
 * Deterministic: what is not known stays, and the formula parser refuses it.
 */
import { fold } from '../raceDoc/text';
import { parseFormula, FORMULA_LIMITS } from '../summon/formula';

export interface IFormulaNames {
  /** "do <class>" is the summoner. */
  className?: string;
  /** "de <name>" is the creature. */
  summonName?: string;
}

export type TTranslation =
  | { ok: true; formula: string }
  | { ok: false; reason: string };

export const ATTRIBUTE_NAMES: Record<string, string> = {
  forca: 'for',
  for: 'for',
  destreza: 'des',
  des: 'des',
  constituicao: 'con',
  con: 'con',
  inteligencia: 'int',
  int: 'int',
  sabedoria: 'sab',
  sab: 'sab',
  carisma: 'car',
  car: 'car',
};

const ATTRIBUTE =
  /\b(mod|modificador|valor)\b\.?(?: de)? +(forca|destreza|constituicao|inteligencia|sabedoria|carisma|for|des|con|int|sab|car)\b( *§[ic])?/g;
const PROFICIENCY = /\b(?:bonus de )?proficiencia\b(?: *§i)?/g;
const LEVEL =
  /\bnivel\b(?: atual)?(?: *§i| d[eo] vinculo| da classe(?: *§i)?)?/g;
const BOUND = /[;,(] *(minimo|maximo)(?: de)? +(\d{1,5}) *\)?$/;

export function translateFormula(
  source: string,
  { className, summonName }: IFormulaNames = {},
  integer = true
): TTranslation {
  const refuse = (reason: string): TTranslation => ({ ok: false, reason });
  if (source.length > FORMULA_LIMITS.chars * 2) {
    return refuse('Texto longo demais para uma fórmula.');
  }
  let text = fold(source).replace(/\s+/g, ' ').replace(/[–—]/g, '-');
  while (text.endsWith('.')) text = text.slice(0, -1).trim();

  const owners: [string, string][] = [
    ['da invocacao vinculada', '§c'],
    ['da criatura', '§c'],
    ['da invocacao', '§c'],
    ['do espirito', '§c'],
    ['da especie', '§c'],
    ['do invocador', '§i'],
  ];
  for (const [name, mark] of [
    [className, '§i'],
    [summonName, '§c'],
  ] as const) {
    if (!name?.trim()) continue;
    for (const article of ['do', 'da', 'de']) {
      owners.push([`${article} ${fold(name)}`, mark]);
    }
  }
  owners.sort((a, b) => b[0].length - a[0].length);
  for (const [phrase, mark] of owners) text = text.split(phrase).join(mark);

  const bound = BOUND.exec(text);
  if (bound) text = text.slice(0, bound.index).trim();

  let ambiguous = '';
  text = text
    .replace(ATTRIBUTE, (all, kind: string, attribute: string, owner = '') => {
      if (!owner) {
        ambiguous = `${kind} ${attribute}`;
        return all;
      }
      const prefix = kind === 'valor' ? 'valor' : 'mod';
      const suffix = owner.trim() === '§i' ? 'invocador' : 'criatura';
      return `${prefix}_${ATTRIBUTE_NAMES[attribute]}_${suffix}`;
    })
    .replace(PROFICIENCY, 'proficiencia')
    .replace(LEVEL, 'nivel')
    .replace(/(\d) *x *(?=[\d(a-z])/g, '$1 * ')
    .replace(/([\w)]) x (?=[\w(])/g, '$1 * ')
    .replace(/×/g, '*')
    .replace(/−/g, '-')
    .replace(/÷/g, '/')
    .replace(/ +/g, ' ')
    .trim();

  if (ambiguous) {
    return refuse(
      `“${ambiguous.toUpperCase()}” não diz de quem é (do invocador ou da criatura).`
    );
  }
  if (bound) {
    text = `${bound[1] === 'minimo' ? 'max' : 'min'}(${bound[2]}; ${text})`;
  }
  const parsed = parseFormula(text, { integer });
  return parsed.ok ? { ok: true, formula: text } : refuse(parsed.error);
}
