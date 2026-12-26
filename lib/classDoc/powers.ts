import type { IKitCost, IKitTable } from '../../db/classDrafts/classKit.d';
import { clean, fold } from '../raceDoc/text';
import { POWER_HEADER, tableOf } from './lines';

export interface IPowerText {
  /** Editorial number; newer documents leave some powers without one. */
  ref?: string;
  name: string;
  /** Level written in the header ("Name — nível 1"). */
  level?: number;
  tags: string[];
  /** The document only brought the mechanical summary. */
  summaryOnly: boolean;
  /** "Resumo:", when a fuller text follows it. */
  summary?: string;
  /** The fuller text came under a "Descrição completa:" label. */
  labelled: boolean;
  description: string;
  tables: IKitTable[];
}

const FULL = /^Descrição completa: */;

const upper = (text: string) =>
  text.replace(/^./, (c) => c.toLocaleUpperCase('pt-BR'));

/** Wrapped lines become one; list items (and what follows one) keep theirs. */
function paragraph(lines: string[]) {
  return lines.reduce((out, line, i) => {
    if (!i) return clean(line);
    const own = line.startsWith('- ') || lines[i - 1].startsWith('- ');
    return `${out}${own ? '\n' : ' '}${clean(line)}`;
  }, '');
}

/** Reads one power block ("**P95 — Name.** [tag] text..."), literally. */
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
    if (para.length) parts.push(paragraph(para));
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
      if (table.length || FULL.test(line.trim())) flush();
      para.push(line.trim());
    }
  }
  flush();

  let summary: string | undefined;
  let summaryOnly = false;
  let labelled = false;
  if (parts[0]?.startsWith('Resumo: ')) {
    const first = parts.shift()!.slice('Resumo: '.length);
    if (parts.length) {
      summary = upper(first);
      labelled = FULL.test(parts[0]);
      if (labelled) parts[0] = upper(parts[0].replace(FULL, ''));
    } else {
      summaryOnly = true;
      parts.push(first);
    }
  }

  const title = clean(header[2] ?? header[3]).replace(/\.$/, '');
  const level = title.match(/ — nível (\d+)$/i);

  return {
    ...(header[1] ? { ref: `P${header[1]}` } : {}),
    name: level ? title.slice(0, level.index) : title,
    ...(level ? { level: Number(level[1]) } : {}),
    tags,
    ...(summary ? { summary } : {}),
    summaryOnly,
    labelled,
    description: parts.join('\n\n'),
    tables,
  };
}

const RESOURCES: Record<string, string> = {
  pc: 'pc',
  pm: 'pm',
  mp: 'pm',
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
