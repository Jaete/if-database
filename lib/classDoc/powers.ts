import type { IKitCost, IKitTable } from '../../db/classDrafts/classKit.d';
import { clean, fold } from '../raceDoc/text';
import { POWER_HEADER, tableOf } from './lines';

export interface IPowerText {
  ref: string;
  number: number;
  name: string;
  tags: string[];
  /** The document only brought the mechanical summary. */
  summaryOnly: boolean;
  description: string;
  tables: IKitTable[];
}

/** Reads one "**P95 — Name.** [tag] text..." block, literally. */
export function readPower(raw: string[]): IPowerText {
  const header = raw[0].match(POWER_HEADER)!;
  let rest = [raw[0].slice(header[0].length), ...raw.slice(1)];

  const tags: string[] = [];
  const start = rest.findIndex((line) => line.trim());
  if (start >= 0) {
    let line = rest[start].trim();
    let tag: RegExpMatchArray | null;
    while ((tag = line.match(/^\[([^\]]+)\]\s*/))) {
      tags.push(tag[1]);
      line = line.slice(tag[0].length);
    }
    rest = [...rest.slice(0, start), line, ...rest.slice(start + 1)];
  }

  const parts: string[] = [];
  const tables: IKitTable[] = [];
  let para: string[] = [];
  let table: string[] = [];
  const flush = () => {
    if (para.length) parts.push(clean(para.join(' ')));
    if (table.length) {
      parts.push(`[[tabela:${tables.length}]]`);
      tables.push(tableOf(table));
    }
    para = [];
    table = [];
  };
  for (const line of rest) {
    const isRow = line.trim().startsWith('|');
    if (!line.trim()) flush();
    else if (isRow) {
      if (para.length) flush();
      table.push(line);
    } else {
      if (table.length) flush();
      para.push(line.trim());
    }
  }
  flush();

  let summaryOnly = false;
  if (parts[0]?.startsWith('Resumo: ')) {
    summaryOnly = true;
    parts[0] = parts[0].slice('Resumo: '.length);
  }

  return {
    ref: `P${header[1]}`,
    number: Number(header[1]),
    name: clean(header[2]).replace(/\.$/, ''),
    tags,
    summaryOnly,
    description: parts.join('\n\n'),
    tables,
  };
}

const RESOURCES: Record<string, string> = {
  pc: 'pc',
  pm: 'pm',
  gil: 'gil',
  show: 'show',
  leitura: 'leitura',
  selo: 'selos',
  selos: 'selos',
  marca: 'marcas',
  marcas: 'marcas',
  ca: 'ca',
};

/** A "Custo" cell. "—" means no cost; anything unusual keeps only its text. */
export function parseCosts(cell: string): IKitCost[] {
  const text = clean(cell);
  if (!text || text === '—') return [];
  return text.split(' + ').map((part) => {
    const simple = part.match(/^\+?(\d+) (\p{L}+)$/u);
    const resource = simple && RESOURCES[fold(simple[2])];
    if (simple && resource) {
      return { text: part, resource, amount: Number(simple[1]) };
    }
    // Variable or conditional ("CA", "Depósito 15 × prof. Gil", "3 Gil / 1 PC").
    const only = RESOURCES[fold(part)];
    return only ? { text: part, resource: only } : { text: part };
  });
}

/**
 * Action type, only when the text OPENS with it (optionally after a "Requer
 * ..." sentence). Anything further in is not classification we can trust.
 */
export function typeFromText(description: string): string | undefined {
  const opening = description.replace(/^Requer [^.]+\.\s*/, '');
  return opening.match(
    /^(Ação Completa|Ação Padrão|Ação Bônus|Ativação livre|Reação|Passiva)/
  )?.[1];
}
