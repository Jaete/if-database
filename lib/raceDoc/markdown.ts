import type { IRaceTraitTable } from '../../db/races/race.d';
import { clean } from './text';

export type TElement =
  | { t: 'p'; text: string }
  | { t: 'ul'; items: string[] }
  | { t: 'table'; table: IRaceTraitTable }
  | { t: 'h3'; text: string }
  | { t: 'h4'; text: string };

export const splitRow = (line: string) =>
  line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => clean(cell));

export const isAlignRow = (cells: string[]) =>
  cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));

/** Linhas → parágrafos, listas, tabelas e títulos de nível 3/4. */
export function elementsOf(lines: string[]): TElement[] {
  const out: TElement[] = [];
  let para: string[] = [];
  let list: string[] = [];
  let table: string[] = [];
  const flush = () => {
    if (para.length) {
      out.push({ t: 'p', text: clean(para.join(' ')) });
      para = [];
    }
    if (list.length) {
      out.push({ t: 'ul', items: list });
      list = [];
    }
    if (table.length) {
      const rows = table.map(splitRow).filter((cells) => !isAlignRow(cells));
      out.push({
        t: 'table',
        table: { head: rows[0] ?? [], rows: rows.slice(1) },
      });
      table = [];
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim() || /^-{3,}$/.test(line.trim())) {
      flush();
    } else if (/^\*\*Fim do cadastro/.test(line.trim())) {
      flush();
    } else if (line.startsWith('#### ')) {
      flush();
      out.push({ t: 'h4', text: clean(line.slice(5)) });
    } else if (line.startsWith('### ')) {
      flush();
      out.push({ t: 'h3', text: clean(line.slice(4)) });
    } else if (line.trimStart().startsWith('|')) {
      if (para.length || list.length) flush();
      table.push(line);
    } else if (/^\s*-\s+/.test(line)) {
      if (para.length || table.length) flush();
      list.push(clean(line.replace(/^\s*-\s+/, '')));
    } else {
      if (list.length || table.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return out;
}

/** Parágrafos e listas viram o texto corrido da habilidade/seção. */
export function proseOf(elements: TElement[]): string {
  return elements
    .flatMap((el) =>
      el.t === 'p'
        ? [el.text]
        : el.t === 'ul'
          ? [el.items.map((item) => `- ${item}`).join('\n')]
          : []
    )
    .join('\n\n');
}

/**
 * Like `proseOf`, but sub-headings and tables are kept as text (tables as
 * "a · b" lines) instead of being dropped; `lossy` says some were present.
 */
export function proseKeeping(elements: TElement[]): {
  text: string;
  lossy: boolean;
} {
  const lossy = elements.some((el) => el.t !== 'p' && el.t !== 'ul');
  return { text: lossy ? plainOf(elements) : proseOf(elements), lossy };
}

/** Everything of a section as plain text (tables as "a · b · c" lines). */
export function plainOf(elements: TElement[]): string {
  return elements
    .map((el) => {
      if (el.t === 'p') return el.text;
      if (el.t === 'ul') return el.items.map((item) => `- ${item}`).join('\n');
      if (el.t === 'table')
        return [el.table.head, ...el.table.rows]
          .map((row) => row.join(' · '))
          .join('\n');
      return el.text;
    })
    .filter(Boolean)
    .join('\n\n');
}
