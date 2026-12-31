/**
 * The one-off conversion of what was stored before the text format existed.
 * Pure: it only finds marks to add, and says what it could not settle.
 */

/** The upper case lines that are titles, in sentence case. */
export const TITLES: Record<string, string> = {
  'ARMAS DE MONGE E DEFESA': 'Armas de Monge e defesa',
  'ARQUÉTIPOS E PROGRESSÃO': 'Arquétipos e progressão',
  'AVATAR E COMANDO': 'Avatar e comando',
  'CAPACIDADE DE INVOCAÇÃO (CI)': 'Capacidade de invocação (CI)',
  'COMANDANTE ÓSSEO E CRIAÇÕES': 'Comandante Ósseo e criações',
  'COMANDOS E ECONOMIA DE AÇÕES': 'Comandos e economia de ações',
  CONJURAÇÃO: 'Conjuração',
  'CONTRATO E AFINIDADE': 'Contrato e afinidade',
  'CORPO E ENERGIA': 'Corpo e energia',
  'DERROTA E SEGURANÇA': 'Derrota e segurança',
  DESENVOLVIMENTO: 'Desenvolvimento',
  'MAGIA E NECROMANCIA': 'Magia e necromancia',
  'MANIPULAÇÃO BÁSICA DE CHI': 'Manipulação Básica de Chi',
  'PONTOS DE VIDA E MANA': 'Pontos de vida e Mana',
  'PONTOS DE VIDA E RECURSOS': 'Pontos de vida e recursos',
  'TÉCNICAS MARCIAIS': 'Técnicas marciais',
};

export const MANA_TITLE = 'Custo de Mana por círculo';
const FIRST_COLUMN = 'Círculo';
const LEVEL_COLUMN = 'Nível mínimo';
const MANA_LINE = /^(\d|Total): Nível mínimo ([^;]+); (.+)\.$/;

const paragraphsOf = (text: string) =>
  text
    .split(/\n[ \t]*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

const isShouting = (line: string) =>
  line.length > 3 && /\p{Lu}{2}/u.test(line) && !/\p{Ll}/u.test(line);

interface IManaRow {
  labels: string[];
  cells: string[];
}

function manaRow(paragraph: string): IManaRow | null {
  const found = MANA_LINE.exec(paragraph);
  if (!found) return null;
  const [, circle, level, rest] = found;
  const pairs = rest.split('; ').map((part) => /^(.*\S) (\S+)$/.exec(part));
  if (pairs.some((pair) => !pair)) return null;
  return {
    labels: pairs.map((pair) => pair![1]),
    cells: [circle, level, ...pairs.map((pair) => pair![2])],
  };
}

const row = (cells: string[]) => `| ${cells.join(' | ')} |`;

export interface IRulesConversion {
  value: string;
  titles: { before: string; after: string }[];
  /** The paragraphs that became the table, and the table. */
  mana: { lines: string[]; table: string } | null;
  /** Upper case lines and mana-like lines left as they are. */
  unsettled: string[];
}

/** `value` is the rules field: paragraphs separated by a blank line. */
export function convertRules(value: string): IRulesConversion {
  const titles: IRulesConversion['titles'] = [];
  const unsettled: string[] = [];
  let mana: IRulesConversion['mana'] = null;

  const titled = paragraphsOf(value).map((paragraph) =>
    paragraph
      .split('\n')
      .map((line) => {
        const before = line.trim();
        const after = TITLES[before];
        if (after) {
          titles.push({ before, after: `## ${after}` });
          return `## ${after}`;
        }
        if (isShouting(before)) unsettled.push(before);
        return line;
      })
      .join('\n')
  );

  const rows = titled.map(manaRow);
  const first = rows.findIndex(Boolean);
  const out = [...titled];
  if (first >= 0) {
    let end = first;
    while (rows[end]) end += 1;
    const run = rows.slice(first, end) as IManaRow[];
    const labels = run[0].labels.join('|');
    if (run.every((r) => r.labels.join('|') === labels)) {
      const head = [FIRST_COLUMN, LEVEL_COLUMN, ...run[0].labels];
      const table = [
        `### ${MANA_TITLE}`,
        row(head),
        row(head.map(() => '---')),
        ...run.map((r) => row(r.cells)),
      ].join('\n');
      mana = { lines: titled.slice(first, end), table };
      out.splice(first, end - first, table);
    }
  }
  unsettled.push(...out.filter((p) => /^(\d|Total): Nível mínimo/.test(p)));

  const next = out.join('\n\n');
  return {
    value: titles.length || mana ? next : value,
    titles,
    mana,
    unsettled,
  };
}

/** How a flattened text reads once its line breaks are collapsed again. */
export const collapse = (text: string) => text.replace(/\s+/g, ' ').trim();

/**
 * A table flattened into one line, split by the column count of its `|---|`
 * line. Empty cells are kept; `null` when the count does not close.
 */
export function splitFlatTable(text: string): string | null {
  if (text.includes('\n')) return null;
  const parts = text.trim().split('|');
  if (parts.shift() !== '' || parts.pop() !== '') return null;
  const isRule = (cell: string) => /^\s*:?-{3,}:?\s*$/.test(cell);
  const at = parts.findIndex(isRule);
  if (at < 0) return null;
  let width = 0;
  while (at + width < parts.length && isRule(parts[at + width])) width += 1;
  // Each row is `width` cells plus the gap between two pipes.
  if (at !== width + 1 || (parts.length + 1) % (width + 1) !== 0) return null;
  const lines: string[] = [];
  for (let i = 0; i < parts.length; i += width + 1) {
    if (i && parts[i - 1].trim()) return null;
    lines.push(`|${parts.slice(i, i + width).join('|')}|`);
  }
  return lines.join('\n');
}

const words = (text: string) =>
  text.toLocaleLowerCase('pt-BR').match(/[\p{L}\p{N}]+/gu) ?? [];

/** Words of one text that the other does not have, ignoring order and case. */
export function missingWords(from: string, to: string): string[] {
  const left = new Map<string, number>();
  for (const word of words(to)) left.set(word, (left.get(word) ?? 0) + 1);
  return words(from).filter((word) => {
    const count = left.get(word) ?? 0;
    left.set(word, count - 1);
    return count <= 0;
  });
}

type TNoteKits = Partial<
  Record<'kit' | 'kitBase', { notes: { text: string }[] }>
>;

/**
 * The `$set` paths that write the converted notes on the class as it is stored
 * now, `kitBase` included even if it was only created after the plan. `null`
 * when a note to convert is no longer there.
 */
export function noteUpdates(
  current: TNoteKits,
  fixes: { index: number; text: string }[]
): Record<string, string> | null {
  const set: Record<string, string> = {};
  for (const fix of fixes) {
    for (const field of ['kit', 'kitBase'] as const) {
      const now = current[field]?.notes[fix.index]?.text;
      const same = now !== undefined && collapse(now) === collapse(fix.text);
      if (same && now !== fix.text) {
        set[`${field}.notes.${fix.index}.text`] = fix.text;
      }
      // `kit` is where the plan read it; `kitBase` may differ or not exist.
      if (field === 'kit' && !same) return null;
    }
  }
  return set;
}
