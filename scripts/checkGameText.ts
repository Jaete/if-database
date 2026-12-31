/**
 * Reads every stored text of classes and spells and checks that the parser
 * loses no word. Read only: raw collections, no models, no writes.
 *
 *   npx tsx --env-file=.env scripts/checkGameText.ts
 */
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';
import { parseTables, tablesText } from '../lib/classKitEdits/tables';
import { normalize } from '../lib/gameText/normalize';
import { parse, type TBlock, type TLine } from '../lib/gameText/parse';
import { plainOf } from '../lib/gameText/plain';

interface IStoredTable {
  head?: string[];
  headers?: string[];
  rows?: string[][];
}

interface IText {
  where: string;
  text: string;
  tables: IStoredTable[];
}

/** Ids and addresses, which no screen reads as text. */
const SKIP =
  /^(_id|id|slug|url|sourceUrl|image|imageId|cardImage|by|ref|status|kind)$/;

function collect(value: unknown, where: string, out: IText[]): void {
  if (typeof value === 'string') {
    out.push({ where, text: value, tables: [] });
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => collect(v, `${where}[${i}]`, out));
    // The screen joins these before reading them.
    if (where.endsWith('.sharedRules')) {
      out.push({ where, text: value.join('\n\n'), tables: [] });
    }
  } else if (value && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    const tables = Array.isArray(record.tables)
      ? (record.tables as IStoredTable[])
      : [];
    for (const [key, child] of Object.entries(record)) {
      if (SKIP.test(key) || key === 'tables') continue;
      if (key === 'description' && typeof child === 'string') {
        out.push({ where: `${where}.${key}`, text: child, tables });
      } else collect(child, `${where}.${key}`, out);
    }
    // An edit of the tables field is stored as text of its own.
    collect(
      tables.map((t) => [t.head ?? t.headers ?? [], t.rows ?? []]),
      `${where}.tables`,
      out
    );
  }
}

const words = (text: string) => text.match(/[\p{L}\p{N}]+/gu) ?? [];
const lineText = (line: TLine) => line.map((p) => p.text).join('');
const cellsOf = (t: IStoredTable) =>
  [...(t.head ?? t.headers ?? []), ...(t.rows ?? []).flat()].join(' ');

function blockText(block: TBlock, tables: IStoredTable[]): string {
  switch (block.type) {
    case 'p':
      return block.lines.map(lineText).join(' ');
    case 'h2':
    case 'h3':
      return lineText(block.inline);
    case 'table':
      return [block.head, ...block.rows].flat().map(lineText).join(' ');
    case 'tableRef':
      return tables[block.index] ? cellsOf(tables[block.index]) : '';
    case 'list': {
      let number = block.start ?? 1;
      return block.items
        .map((item) => {
          number = item.value ?? number;
          const marker = block.ordered ? `${number} ` : '';
          number += 1;
          const subs = (item.sublists ?? []).map((s) => blockText(s, tables));
          return `${marker}${item.lines.map(lineText).join(' ')} ${subs.join(' ')}`;
        })
        .join(' ');
    }
  }
}

/** The words the stored text has, in the order the screen shows them. */
function expected({ text, tables }: IText): string[] {
  const placed = new Set<number>();
  const source = text
    // A checkbox is drawn, not written.
    .replace(/^(\s*(?:-{1,4}|[•·*])\s+)\[[ xX]\](?=\s+\S)/gm, '$1')
    .replace(/\[\[tabela:(\d+)\]\]/g, (_, n) => {
      placed.add(Number(n));
      const table = tables[Number(n)];
      return table ? ` ${cellsOf(table)} ` : ' ';
    });
  const loose = tables.filter((_, i) => !placed.has(i)).map(cellsOf);
  return words([source, ...loose].join(' '));
}

function firstDifference(a: string[], b: string[]): string | null {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    if (a[i] !== b[i]) {
      return `esperado "${a.slice(i, i + 6).join(' ')}", lido "${b.slice(i, i + 6).join(' ')}"`;
    }
  }
  return null;
}

async function main() {
  await connectDB();
  const db = mongoose.connection.db!;
  const texts: IText[] = [];
  const counted: Record<string, number> = {};
  for (const name of ['classes', 'classdrafts', 'spells']) {
    const docs = await db.collection(name).find().toArray();
    counted[name] = docs.length;
    for (const { _id, ...doc } of docs) {
      collect(doc, `${name}/${doc.slug ?? _id}`, texts);
    }
  }

  const losses: string[] = [];
  const found: Record<string, number> = {};
  const add = (key: string, n = 1) => {
    found[key] = (found[key] ?? 0) + n;
  };

  for (const entry of texts) {
    const blocks = parse(entry.text, entry.tables.length);
    for (const block of blocks) {
      add(block.type === 'list' && block.ordered ? 'ordered list' : block.type);
    }
    if (/"(bold|italic)":true/.test(JSON.stringify(blocks))) {
      add('texts with emphasis');
    }

    const shown = words(
      blocks.map((b) => blockText(b, entry.tables)).join(' ')
    );
    const lost = firstDifference(expected(entry), shown);
    if (lost) losses.push(`parse ${entry.where}: ${lost}`);

    // `plainOf` leaves the registered tables to its caller.
    const bare = { ...entry, tables: [] };
    const plain = firstDifference(expected(bare), words(plainOf(entry.text)));
    if (plain) losses.push(`plainOf ${entry.where}: ${plain}`);

    const clean = normalize(entry.text);
    if (clean !== entry.text) add('changed by normalize');
    const kept = firstDifference(
      expected(bare),
      expected({ ...bare, text: clean })
    );
    if (kept) losses.push(`normalize ${entry.where}: ${kept}`);
    if (normalize(clean) !== clean) {
      losses.push(`normalize twice ${entry.where}`);
    }

    // The staff table field must keep reading what it writes.
    if (entry.tables.every((t) => t.head)) {
      const typed = tablesText(
        entry.tables as { head: string[]; rows: string[][] }[]
      );
      if (tablesText(parseTables(typed)) !== typed) {
        losses.push(`tables ${entry.where}`);
      }
    }
  }

  console.log('documents', counted);
  console.log('texts', texts.length);
  console.log('blocks', found);
  console.log(`losses: ${losses.length}`);
  for (const loss of losses.slice(0, 40)) console.log(`  ${loss}`);
  if (losses.length) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(disconnectDB);
