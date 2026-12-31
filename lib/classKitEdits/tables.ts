/**
 * The tables of an ability as one text field: a line per row, cells separated
 * by `|`, the header first, and a blank line between tables. Pure.
 */
import type { IKitTable } from '../../db/classes/classKit.d';

const MARKER = /\[\[tabela:(\d+)\]\]/g;
/** The `---|---` line of a Markdown table. */
const RULE = /^:?-{3,}:?$/;

const cellText = (cell: string) =>
  cell.replace(/\s+/g, ' ').replace(/\|/g, '/').trim();

function rowText(cells: string[]): string {
  const row = cells.map(cellText).join(' | ').trim();
  // Outer pipes are dropped on reading, so empty edge cells need a pair.
  return row.startsWith('|') && row.endsWith('|') ? `| ${row} |` : row;
}

export function readRow(line: string): string[] {
  const row = line.trim();
  const framed = row.length > 1 && row.startsWith('|') && row.endsWith('|');
  return (framed ? row.slice(1, -1) : row).split('|').map((c) => c.trim());
}

export const tablesText = (tables: readonly IKitTable[] = []): string =>
  tables.map((t) => [t.head, ...t.rows].map(rowText).join('\n')).join('\n\n');

export function parseTables(text: string): IKitTable[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n/)
    .map((block) => block.split('\n').filter((line) => line.trim()))
    .filter((lines) => lines.length)
    .map((lines) => {
      const [head, ...rows] = lines.map(readRow);
      if (rows[0]?.every((cell) => RULE.test(cell))) rows.shift();
      return { head, rows };
    });
}

/** What is wrong with the tables as typed, or `null`. */
export function tablesError(tables: readonly IKitTable[]): string | null {
  for (const [i, { head, rows }] of tables.entries()) {
    const where = `Tabela ${i + 1}`;
    if (head.length < 2) {
      return `${where}: separe as colunas com |, começando pela linha dos títulos.`;
    }
    if (!rows.length) return `${where}: falta ao menos uma linha.`;
    const crooked = rows.findIndex((row) => row.length !== head.length);
    if (crooked >= 0) {
      return `${where}: a linha ${crooked + 1} tem ${rows[crooked].length} colunas e os títulos são ${head.length}.`;
    }
  }
  return null;
}

/** Positions of the tables that no marker of the text places. */
export function looseTables(text: string, count: number): number[] {
  const placed = new Set([...text.matchAll(MARKER)].map((m) => Number(m[1])));
  return Array.from({ length: count }, (_, i) => i).filter(
    (i) => !placed.has(i)
  );
}

/** The text with a marker at the end for each table it does not place. */
export const withLooseTables = (text: string, count: number): string =>
  [text, ...looseTables(text, count).map((i) => `[[tabela:${i}]]`)]
    .filter(Boolean)
    .join('\n\n');
