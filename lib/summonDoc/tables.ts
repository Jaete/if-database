/** Which table is which, and the context the readers of its rows share. */
import { fold } from '../raceDoc/text';
import { isAbsent } from './fields';
import type { ISection, TBlock } from './read';
import type { TReport } from './warnings';
import type { IFormulaNames } from './formulas';

export type TTable = Extract<TBlock, { t: 'table' }>;

export interface IRow {
  label: string;
  /** `label` folded. */
  key: string;
  value: string;
  /** "Label: value", for the warnings. */
  line: string;
}

export const rowsOf = (table: TTable): IRow[] =>
  table.rows.map(([label = '', value = '']) => {
    return { label, key: fold(label), value, line: `${label}: ${value}` };
  });

/** The column whose head starts with `start`, or `fallback`. */
export const columnOf = (table: TTable, start: string, fallback = -1) => {
  const at = table.head.findIndex((h) => fold(h).startsWith(start));
  return at === -1 ? fallback : at;
};

export interface IContext {
  report: TReport;
  names: IFormulaNames;
}

export const MESSAGES = {
  row: 'Linha de tabela sem campo no cadastro, não importada.',
  prose: 'Trecho sem campo no cadastro, não importado.',
  formula:
    'Não consegui transformar em fórmula; o documento não preencheu o campo.',
  value: 'Não entendi o valor; o documento não preencheu o campo.',
  negation: 'A célula começa negando e diz mais que isso; o campo ficou vazio.',
  partial:
    'O campo foi preenchido, mas a célula diz mais do que ele guarda: confira.',
  repeated: 'Linha repetida: vale a primeira; esta não foi importada.',
} as const;

/** True the first time a field is filled by a table; after that it warns. */
export const onceIn = (report: TReport, section: string) => {
  const taken = new Set<string>();
  return (field: string, line: string) => {
    if (!taken.has(field)) {
      taken.add(field);
      return true;
    }
    report.add(section, MESSAGES.repeated, line);
    return false;
  };
};

export const NAME_ROW = /^(?:nome da especie|nome da invocacao|especie)$/;

export type TTableKind =
  | 'identity'
  | 'attributes'
  | 'progression'
  | 'autonomy'
  | 'activation'
  | 'stats'
  | 'unknown';

export function kindOf(table: TTable, section: ISection): TTableKind {
  const head = table.head.map(fold);
  const keys = table.rows.map((row) => fold(row[0] ?? ''));
  if (head[0]?.startsWith('atributo')) return 'attributes';
  if (
    head.some((h) => h.startsWith('nivel')) &&
    head.some((h) => h === 'marco' || h.startsWith('estado'))
  ) {
    return 'progression';
  }
  if (keys.some((k) => NAME_ROW.test(k))) return 'identity';
  if (
    /autonomia|limites da criatura/.test(section.key) ||
    head[0] === 'recurso'
  ) {
    return 'autonomy';
  }
  if (keys.includes('ativacao')) return 'activation';
  if (
    head.some((h) => h.includes('formula')) ||
    keys.some((k) =>
      /^(?:pv\b|pontos de vida|ca\b|classe de armadura|deslocamento|salvaguardas)/.test(
        k
      )
    )
  ) {
    return 'stats';
  }
  return 'unknown';
}

/** The cells no reader of this kind of table takes. */
export function reportUnusedCells(
  table: TTable,
  kind: TTableKind,
  section: string,
  report: TReport
) {
  if (!table.aligned) {
    report.add(
      section,
      'Tabela sem a linha "|---|": a primeira linha foi tomada como cabeçalho.',
      table.head.join(' | ')
    );
  }
  // An unknown table is reported whole.
  if (kind === 'unknown') return;
  const used =
    kind === 'attributes'
      ? [0, columnOf(table, 'valor', 1), columnOf(table, 'mod')]
      : kind === 'progression'
        ? ['nivel', 'marco', 'estado'].map((start) => columnOf(table, start))
        : [0, 1];
  for (const row of table.rows) {
    const [label = '', ...rest] = row;
    if (kind !== 'progression' && label && rest.every((cell) => !cell)) {
      report.add(section, 'Linha de tabela sem valor.', label);
    }
    row.forEach((cell, at) => {
      if (used.includes(at) || isAbsent(cell)) return;
      const column = table.head[at] ? `${table.head[at]}: ` : '';
      report.add(
        section,
        'Coluna sem campo no cadastro, não importada.',
        `${label}: ${column}${cell}`
      );
    });
  }
}
