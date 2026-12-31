/**
 * The abbreviations and game terms explained in a tooltip over the text. Pure.
 * Case sensitive and whole words only; nothing is written to the database.
 */

const TERMS = new Map<string, string>([
  ['PV', 'Pontos de Vida'],
  ['PC', 'Pontos de Chi'],
  ['MP', 'Pontos de Mana'],
  ['CI', 'Capacidade de Invocação'],
  [
    'Capacidade de Invocação',
    'Limite em que precisa caber a soma dos custos das criaturas sustentadas',
  ],
  ['CA', 'Classe de Armadura'],
  ['CD', 'Classe de Dificuldade'],
  ['MOD', 'Modificador do atributo'],
  ['FOR', 'Força'],
  ['DES', 'Destreza'],
  ['CON', 'Constituição'],
  ['INT', 'Inteligência'],
  ['SAB', 'Sabedoria'],
  ['CAR', 'Carisma'],
  ['Prof.', 'Bônus de Proficiência'],
  ['Prof', 'Bônus de Proficiência'],
  ['DV', 'Dado de Vida'],
  ['DPS', 'Dano por segundo: o papel de quem causa dano'],
  ['NPC', 'Personagem do narrador (não jogável)'],
  ['XP', 'Experiência'],
  ['EXP', 'Experiência'],
  ['máx.', 'Máximo'],
  ['máx', 'Máximo'],
  ['mín.', 'Mínimo'],
  ['mín', 'Mínimo'],
]);

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const WORDS = [...TERMS.keys()]
  .sort((a, b) => b.length - a.length)
  // "máx" without the dot only as a function: "máx(4, …)".
  .map((w) => (w === 'máx' || w === 'mín' ? `${w}(?=\\()` : escapeRe(w)))
  .join('|');

// Levels N1–N20 and circles C0–C9, "C1+" and "C0–3".
const PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}_]|\\p{L}-)(?:(${WORDS})|N(20|1\\d|[1-9])|C(\\d)(?:[–-](\\d))?(\\+)?)(?![\\p{L}\\p{N}_])`,
  'gu'
);

/** These are also Portuguese words when a line is written in capitals. */
const AMBIGUOUS = new Set(['FOR', 'DES', 'CON', 'CAR', 'INT', 'SAB', 'MOD']);

const SHOUTED = /^\p{Lu}{2,}$/u;

/** "SE FOR CRÍTICO": a neighbour in capitals that is not an abbreviation. */
function inShout(text: string, from: number, to: number): boolean {
  const before = /(\p{L}+)[ \t]+$/u.exec(text.slice(0, from))?.[1];
  const after = /^[ \t]+(\p{L}+)/u.exec(text.slice(to))?.[1];
  return [before, after].some((w) => !!w && SHOUTED.test(w) && !TERMS.has(w));
}

const circle = (n: string) => (n === '0' ? '0 (truques)' : n);

function meaningOf(match: RegExpExecArray): string {
  const [, word, level, from, to, plus] = match;
  if (word) return TERMS.get(word)!;
  if (level) return `Nível ${level}`;
  if (to) return `Círculos ${from} a ${to} de magia`;
  if (plus) return `${from}º círculo de magia ou superior`;
  return from === '0' ? `Círculo ${circle(from)}` : `${from}º círculo de magia`;
}

export interface IGlossaryPart {
  text: string;
  /** Present on a recognised term only. */
  meaning?: string;
}

/**
 * `text` split at the terms. With `seen`, a term already in it stays plain, so
 * a block explains each one once.
 */
export function splitGlossary(
  text: string,
  seen?: Set<string>
): IGlossaryPart[] {
  const parts: IGlossaryPart[] = [];
  const re = new RegExp(PATTERN);
  let last = 0;
  for (let match = re.exec(text); match; match = re.exec(text)) {
    const [found] = match;
    const end = match.index + found.length;
    if (AMBIGUOUS.has(found) && inShout(text, match.index, end)) continue;
    const meaning = meaningOf(match);
    if (seen?.has(meaning)) continue;
    seen?.add(meaning);
    if (match.index > last) {
      parts.push({ text: text.slice(last, match.index) });
    }
    parts.push({ text: found, meaning });
    last = end;
  }
  if (last < text.length || !parts.length) {
    parts.push({ text: text.slice(last) });
  }
  return parts;
}
