import type {
  IKitCost,
  IKitLimit,
  IKitPower,
  IKitTable,
} from '../../db/classes/classKit.d';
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
  /** "Ativação: …" lines, by folded label. */
  fields?: Record<string, string>;
  /** Labelled lines followed by text that may or may not continue them. */
  ambiguous?: string[];
}

// ── Labelled fields ──────────────────────────────────────

/** Column or line labels of the fields kept apart from the description. */
export const FIELD_LABELS = [
  'ativacao',
  'gatilho',
  'custo',
  'limite',
  'duracao',
  'alcance',
  'requisitos',
];

/** The colon may sit inside or outside the bold. */
const FIELD_LINE =
  /^(?:- )?\*{0,2}(Ativação|Gatilho|Custo|Limite|Duração|Alcance|Requisitos)(?::\*{0,2}|\*{2}:) +(.+)$/;

/** Labels of the text itself: they never continue a field. */
const TEXT_LABEL = /^(?:Resumo|Descrição completa):/;

const PERIODS: Record<string, IKitLimit['per']> = {
  'turno próprio': 'own-turn',
  turno: 'turn',
  rodada: 'round',
  combate: 'combat',
  'descanso curto ou longo': 'short-or-long-rest',
  'descanso longo': 'long-rest',
};

const PERIOD =
  '(turno próprio|turno|rodada|combate|descanso curto ou longo|descanso longo)';
const SLASH_LIMIT = new RegExp(`(?<![\\d/])(\\d+)/${PERIOD}(?![\\p{L}])`, 'u');
const WORDED_LIMIT = new RegExp(
  `^(uma|duas|três|\\d+) vez(?:es)? por ${PERIOD}$`,
  'i'
);
const TIMES: Record<string, number> = { uma: 1, duas: 2, três: 3 };

/** "1/turno próprio" or "Uma vez por turno próprio". */
export function limitOf(text: string): IKitLimit[] | undefined {
  const slash = text.match(SLASH_LIMIT);
  if (slash) return [{ max: Number(slash[1]), per: PERIODS[slash[2]] }];
  const worded = text.replace(/\.$/, '').match(WORDED_LIMIT);
  if (!worded) return undefined;
  const times = worded[1].toLocaleLowerCase('pt-BR');
  return [
    {
      max: TIMES[times] ?? Number(times),
      per: PERIODS[worded[2].toLocaleLowerCase('pt-BR')],
    },
  ];
}

/** A limit the closed list of periods cannot hold ("1/ativação …"). */
export const OPEN_LIMIT = /(?<![\d/])\d+\/(?!\d)\p{L}[^,.;]*|^Sem limite\b.*/u;

/**
 * Writes the labelled columns or lines of a power. "—" and empty stay absent.
 * `ativacao` is left to the caller, which classifies it.
 */
export function applyFields(
  power: IKitPower,
  fields: Record<string, string | undefined>
) {
  const value = (label: string) => {
    const text = clean(fields[label] ?? '').replace(/\.$/, '');
    return text && text !== '—' ? text : undefined;
  };
  const trigger = value('gatilho');
  const duration = value('duracao');
  const range = value('alcance');
  const limit = value('limite');
  const cost = value('custo');
  const requirement = value('requisitos');
  if (trigger) power.trigger = trigger;
  if (duration) power.duration = duration;
  if (range) power.range = range;
  if (limit) {
    const limits = limitOf(limit);
    if (limits) power.limits = limits;
    else power.limitNote = limit;
  }
  if (cost) power.costs = parseCosts(cost);
  if (requirement) {
    power.requires = [
      ...(power.requires ?? []),
      { kind: 'text', text: requirement },
    ];
  }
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

  /** `field`: a labelled line, out of the summary decision. */
  const parts: { text: string; field?: boolean }[] = [];
  const tables: IKitTable[] = [];
  let para: string[] = [];
  let table: string[] = [];
  const fields: Record<string, string> = {};
  const ambiguous: string[] = [];
  let open: { label: string; value: string; lines: string[] } | undefined;
  const flush = () => {
    if (para.length) parts.push({ text: paragraph(para) });
    if (table.length) {
      parts.push({ text: `[[tabela:${tables.length}]]` });
      tables.push(tableOf(table));
    }
    if (open) {
      parts.push({ text: paragraph(open.lines), field: true });
      // Wrapped value or ability text: with no way to tell, neither is read.
      if (open.lines.length > 1) ambiguous.push(open.label);
      else fields[fold(open.label)] = open.value;
    }
    para = [];
    table = [];
    open = undefined;
  };
  for (const line of rest) {
    const isRow = line.trim().startsWith('|');
    const field = line.trim().match(FIELD_LINE);
    if (field) {
      flush();
      open = { label: field[1], value: field[2], lines: [line.trim()] };
    } else if (!line.trim()) flush();
    else if (open && !isRow && !TEXT_LABEL.test(clean(line))) {
      open.lines.push(line.trim());
    } else if (isRow) {
      if (para.length || open) flush();
      table.push(line);
    } else {
      if (table.length || open || FULL.test(line.trim())) flush();
      para.push(line.trim());
    }
  }
  flush();

  let summary: string | undefined;
  let summaryOnly = false;
  let labelled = false;
  const [lead, full] = parts.filter((part) => !part.field);
  if (lead?.text.startsWith('Resumo: ')) {
    const first = lead.text.slice('Resumo: '.length);
    if (full) {
      parts.splice(parts.indexOf(lead), 1);
      summary = upper(first);
      labelled = FULL.test(full.text);
      if (labelled) full.text = upper(full.text.replace(FULL, ''));
    } else {
      summaryOnly = true;
      lead.text = first;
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
    description: parts.map((part) => part.text).join('\n\n'),
    tables,
    ...(Object.keys(fields).length ? { fields } : {}),
    ...(ambiguous.length ? { ambiguous } : {}),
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
  municao: 'municao',
  municoes: 'municao',
  ca: 'ca',
};

/** "2 PC e 3 munições": split only when both sides are plain costs. */
function joined(part: string) {
  const sides = part.split(' e ');
  const plain = sides.every((side) => {
    const unit = side.match(/^\+?\d+ (\p{L}+)$/u)?.[1];
    return unit && RESOURCES[fold(unit)];
  });
  return plain ? sides : [part];
}

/** A "Custo" cell. "—" means no cost; anything unusual keeps only its text. */
export function parseCosts(cell: string): IKitCost[] {
  const text = clean(cell);
  if (!text || text === '—') return [];
  return text
    .split(' + ')
    .flatMap(joined)
    .map((part) => {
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
