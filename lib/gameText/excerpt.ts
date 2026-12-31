/**
 * The first blocks of a text, up to a size. Pure. It cuts between blocks and
 * list items; only a single oversized paragraph or item is cut inside, at a
 * sentence or word end.
 */
import type { IListItem, TBlock, TLine } from './parse';

const lengthOf = (line: TLine) =>
  line.reduce((sum, part) => sum + part.text.length, 0);

const linesSize = (lines: TLine[]) =>
  lines.reduce((sum, line) => sum + lengthOf(line), 0);

const itemSize = (item: IListItem): number =>
  linesSize(item.lines) +
  (item.sublists ?? []).reduce(
    (sum, sub) => sum + sub.items.reduce((s, i) => s + itemSize(i), 0),
    0
  );

function sizeOf(block: TBlock): number {
  switch (block.type) {
    case 'p':
      return linesSize(block.lines);
    case 'h2':
    case 'h3':
      return lengthOf(block.inline);
    case 'list':
      return block.items.reduce((sum, item) => sum + itemSize(item), 0);
    case 'table':
      return linesSize([block.head, ...block.rows].flat());
    case 'tableRef':
      return 0;
  }
}

/** Where to cut `text`, and whether the cut leaves a sentence unfinished. */
function cutAt(text: string, room: number): [number, boolean] {
  let end = -1;
  for (const match of text.slice(0, room + 1).matchAll(/[.!?](?=\s)/g)) {
    if (match.index < room) end = match.index + 1;
  }
  if (end >= room / 2) return [end, false];
  const space = Math.max(
    text.lastIndexOf(' ', room),
    text.lastIndexOf('\n', room)
  );
  return [space > 0 ? space : room, true];
}

function cutLines(lines: TLine[], room: number): TLine[] {
  const text = lines
    .map((line) => line.map((part) => part.text).join(''))
    .join('\n');
  if (text.length <= room) return lines;
  const [at, open] = cutAt(text, room);
  const out: TLine[] = [];
  let left = at;
  for (const line of lines) {
    if (left <= 0) break;
    const kept: TLine = [];
    for (const part of line) {
      if (left <= 0) break;
      if (part.text.length <= left) {
        kept.push(part);
      } else {
        // Half an address is not a link.
        const piece = { ...part, text: part.text.slice(0, left).trimEnd() };
        delete piece.href;
        kept.push(piece);
      }
      left -= part.text.length;
    }
    out.push(kept);
    left -= 1;
  }
  const tail = out[out.length - 1];
  if (open && tail) tail.push({ text: '…' });
  return out;
}

export function excerptOf(
  blocks: TBlock[],
  limit: number
): { blocks: TBlock[]; truncated: boolean } {
  const total = blocks.reduce((sum, block) => sum + sizeOf(block), 0);
  if (total <= limit) return { blocks, truncated: false };

  const heading = (b: TBlock) => b.type === 'h2' || b.type === 'h3';
  const out: TBlock[] = [];
  let used = 0;
  for (const block of blocks) {
    const size = sizeOf(block);
    if (used + size <= limit) {
      out.push(block);
      used += size;
      continue;
    }
    // Something was already said: stop at this border.
    if (out.some((b) => !heading(b))) break;
    const room = limit - used;
    if (block.type === 'p') {
      out.push({ type: 'p', lines: cutLines(block.lines, room) });
    } else if (block.type === 'list') {
      const items: IListItem[] = [];
      let spent = 0;
      for (const item of block.items) {
        spent += itemSize(item);
        if (spent > room) break;
        items.push(item);
      }
      const first = block.items[0];
      out.push({
        ...block,
        items: items.length
          ? items
          : [{ ...first, lines: cutLines(first.lines, room), sublists: [] }],
      });
    } else {
      out.push(block);
    }
    break;
  }
  while (out.length && heading(out[out.length - 1])) out.pop();
  return { blocks: out, truncated: true };
}
