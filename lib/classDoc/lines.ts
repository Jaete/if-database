import { isAlignRow, splitRow } from '../raceDoc/markdown';

/**
 * The document as blocks that remember their lines, so that every line ends up
 * consumed, ignored with a reason, or reported.
 */

export interface IBlock {
  kind: 'p' | 'table' | 'bullets' | 'quote' | 'image' | 'power';
  /** 0-based line indexes. */
  lines: number[];
  raw: string[];
}

export interface ISection {
  depth: number;
  title: string;
  line: number;
  blocks: IBlock[];
}

/** "**P12 — Name.**", or, unnumbered, "**Name.** [tag]". */
export const POWER_HEADER =
  /^\*\*(?:P(\d+) — (.+?)\*\*|([^*]+?[.!])\*\*(?= *\[))/;

const kindOf = (line: string): IBlock['kind'] => {
  const text = line.trimStart();
  if (text.startsWith('|')) return 'table';
  if (text.startsWith('>')) return 'quote';
  if (/^- /.test(text)) return 'bullets';
  if (/^!\[/.test(text)) return 'image';
  return 'p';
};

/**
 * Splits into heading sections. A power (see POWER_HEADER) swallows everything
 * up to the next power, heading, rule or "**Dependência".
 */
export function sectionsOf(lines: string[]): ISection[] {
  const sections: ISection[] = [
    { depth: 0, title: '', line: -1, blocks: [] as IBlock[] },
  ];
  let block: IBlock | null = null;
  lines.forEach((line, i) => {
    const current = sections[sections.length - 1];
    const heading = line.match(/^(#{1,6}) +(.*)$/);
    const push = (kind: IBlock['kind']) => {
      block = { kind, lines: [i], raw: [line] };
      current.blocks.push(block);
    };
    const append = () => {
      block!.lines.push(i);
      block!.raw.push(line);
    };
    if (heading) {
      block = null;
      sections.push({
        depth: heading[1].length,
        title: heading[2].trim(),
        line: i,
        blocks: [],
      });
    } else if (/^-{3,}$/.test(line.trim())) {
      block = null;
    } else if (POWER_HEADER.test(line)) {
      push('power');
    } else if (/^\*\*Dependência/.test(line)) {
      push('p');
    } else if (block?.kind === 'power') {
      // Blank lines stay inside, they separate paragraphs.
      block.raw.push(line);
      if (line.trim()) block.lines.push(i);
    } else if (!line.trim()) {
      block = null;
    } else {
      const kind = kindOf(line);
      if (block && block.kind === kind && kind !== 'image') append();
      else push(kind);
    }
  });
  return sections;
}

export interface IRow {
  head: string[];
  rows: string[][];
}

export function tableOf(raw: string[]): IRow {
  const rows = raw
    .filter((line) => line.trim().startsWith('|'))
    .map(splitRow)
    .filter((cells) => !isAlignRow(cells));
  return { head: rows[0] ?? [], rows: rows.slice(1) };
}
