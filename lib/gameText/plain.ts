/** The text without its marks, for search, the rules engine and excerpts. */
import { parse, type IListBlock, type TBlock, type TLine } from './parse';

const lineText = (line: TLine) => line.map((part) => part.text).join('');

function listText(list: IListBlock): string[] {
  let number = list.start ?? 1;
  return list.items.flatMap((item) => {
    number = item.value ?? number;
    const lines = item.lines.map(lineText);
    if (list.ordered) lines[0] = `${number}. ${lines[0]}`;
    number += 1;
    return [...lines, ...(item.sublists ?? []).flatMap(listText)];
  });
}

function blockText(block: TBlock): string[] {
  switch (block.type) {
    case 'p':
      return block.lines.map(lineText);
    case 'h2':
    case 'h3':
      return [lineText(block.inline)];
    case 'list':
      return listText(block);
    case 'table':
      return [block.head, ...block.rows].map((row) =>
        row.map(lineText).filter(Boolean).join(' ')
      );
    case 'tableRef':
      return [];
  }
}

/**
 * Line breaks are kept. Registered tables are not included: `[[tabela:N]]` is
 * dropped and whoever needs the cells adds them.
 */
export const plainOf = (text: string): string =>
  parse(text).flatMap(blockText).join('\n');

const MARKED = /[*`•·\n]|^\s*(?:##|-)/;

/**
 * `stripMarks` only for a text that may carry a mark: any other keeps its exact
 * spacing, so a name still matches the stored one.
 */
export const shortText = (text: string): string =>
  MARKED.test(text) ? stripMarks(text) : text;

/** One line, for fields that take no formatting. */
export const stripMarks = (text: string): string =>
  plainOf(text).replace(/\s+/g, ' ').trim();
