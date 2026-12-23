/**
 * Reads the matrix document (markdown tables) and binds each row to the race
 * documents. Pure: scripts/loadHybridMatrix.ts gives it the file contents.
 *
 * The document and the metadata are confidential and gitignored; this file
 * only knows their layout and the generic legend words.
 */

import type {
  IHybridRow,
  IHybridSpeed,
  IHybridTraitRef,
  THybridClass,
  THybridFlag,
  THybridRequirement,
  THybridStrong,
} from '../../db/hybridMatrix/hybridRow.d';
import { parseCreationGrants } from '../raceRules';
import { fold, slugify } from '../raceDoc/text';
import { evolutionKey, rowKey, type IMatrixRace } from './matrix';

export interface IDocRow {
  id: string;
  family: string;
  origin: string;
  trait: string;
  cls: THybridClass;
  strong: THybridStrong;
}

export type TClassCounts = Record<THybridClass, number> & { total: number };

export interface IMatrixDoc {
  rows: IDocRow[];
  /** The document's own coverage table, per family and `total`. */
  coverage: Map<string, TClassCounts>;
  errors: string[];
}

/** Hand-derived data of one row, keyed by row id in the metadata file. */
export interface IRowMeta {
  onlySubraces?: string[];
  /** Row ids, `voo` or `asas`. */
  requires?: string[];
  flags?: THybridFlag[];
  speed?: IHybridSpeed;
  optionSpeed?: Record<string, IHybridSpeed>;
  baseWalk?: number;
  grants?: string;
}

export interface IMatrixMeta {
  rows: Record<string, IRowMeta>;
}

const CLASSES: readonly THybridClass[] = ['C', 'S', 'R', 'A'];
const COST: Record<THybridClass, string> = { C: '1', S: '2', R: '—', A: '0' };
const FLAGS: readonly THybridFlag[] = [
  'hpPerLevel',
  'extraDamage',
  'anatomy',
  'pendingMagic',
];

const STRONG: [string, THybridStrong][] = [
  ['sim', 'yes'],
  ['nao', 'no'],
  ['condicional', 'conditional'],
  ['limitacao', 'limitation'],
  ['estrutural', 'structural'],
  ['pendente', 'pending'],
  ['unico', 'unique'],
];

const cellsOf = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, '')
    .split('|')
    .map((cell) => cell.replace(/\*\*/g, '').trim());

export function parseMatrixDoc(text: string): IMatrixDoc {
  const doc: IMatrixDoc = { rows: [], coverage: new Map(), errors: [] };
  let family = '';
  let table: 'rows' | 'coverage' | null = null;

  text.split(/\r?\n/).forEach((line, i) => {
    const heading = /^#{2,3}\s+(.+)$/.exec(line);
    if (heading) {
      family = line.startsWith('###') ? heading[1].trim() : '';
      table = null;
      return;
    }
    if (!line.trim().startsWith('|')) {
      table = null;
      return;
    }
    const cells = cellsOf(line);
    const first = fold(cells[0] ?? '');
    if (first === 'id') {
      table = 'rows';
      return;
    }
    if (first === 'familia') {
      table = 'coverage';
      return;
    }
    if (!table || /^:?-+:?$/.test(cells[0] ?? '')) return;

    if (table === 'coverage') {
      const [name, c, s, r, a, total] = cells;
      doc.coverage.set(fold(name), {
        C: Number(c),
        S: Number(s),
        R: Number(r),
        A: Number(a),
        total: Number(total),
      });
      return;
    }

    const [id, origin, trait, cls, cost, strong] = cells;
    const fail = (message: string) =>
      doc.errors.push(`linha ${i + 1} (${id}): ${message}`);
    if (!family) return fail('linha fora de uma família.');
    if (!CLASSES.includes(cls as THybridClass)) {
      return fail(`classe desconhecida "${cls}".`);
    }
    // "0 (base)" for the aptitudes.
    if ((cost ?? '').split(' ')[0] !== COST[cls as THybridClass]) {
      return fail(`custo "${cost}" não bate com a classe ${cls}.`);
    }
    const found = STRONG.find(([word]) => fold(strong ?? '').startsWith(word));
    if (!found) return fail(`Sangue Forte desconhecido "${strong}".`);
    if (doc.rows.some((row) => row.id === id)) return fail('id repetido.');
    doc.rows.push({
      id,
      family,
      origin,
      trait,
      cls: cls as THybridClass,
      strong: found[1],
    });
  });

  return doc;
}

export function countClasses(rows: { cls: THybridClass }[]): TClassCounts {
  const counts: TClassCounts = { C: 0, S: 0, R: 0, A: 0, total: rows.length };
  for (const row of rows) counts[row.cls] += 1;
  return counts;
}

/** The parsed rows against the coverage table the document declares. */
export function coverageErrors(doc: IMatrixDoc): string[] {
  if (doc.coverage.size === 0) return ['Tabela de cobertura não encontrada.'];
  const groups = new Map<string, IDocRow[]>([['total', doc.rows]]);
  for (const row of doc.rows) {
    const key = fold(row.family);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const names = new Set([...groups.keys(), ...doc.coverage.keys()]);
  return [...names].flatMap((name) => {
    const got = countClasses(groups.get(name) ?? []);
    const want = doc.coverage.get(name);
    const same =
      want && [...CLASSES, 'total' as const].every((k) => got[k] === want[k]);
    return same
      ? []
      : [
          `cobertura de "${name}": lidas ${JSON.stringify(got)}, declaradas ${JSON.stringify(want ?? null)}.`,
        ];
  });
}

const named = <T extends { slug?: string; name?: string }>(
  list: T[] | undefined,
  name: string
) =>
  list?.find(
    (item) =>
      item.slug === slugify(name) || fold(item.name ?? '') === fold(name)
  );

/** The race, sub-race and grant text a document row belongs to. */
function locate(row: IDocRow, races: IMatrixRace[]) {
  const race = named(races, row.family);
  if (!race) return { error: `raça "${row.family}" não existe no banco.` };
  const origin = fold(row.origin);
  if (origin === 'compartilhada') {
    return {
      race,
      traits: [...(race.traits ?? []), ...(race.baseOnlyTraits ?? [])],
      grants: race.creationGrants,
    };
  }
  const evolution = /^[^:]*:\s*(.+)$/.exec(row.origin);
  if (origin.startsWith('evolucao') && evolution) {
    // With both gender forms ("A / B"), the first one names the evolution.
    const found = named(race.evolutions, evolution[1].split('/')[0].trim());
    if (!found) return { error: `evolução "${row.origin}" não encontrada.` };
    return {
      race,
      subrace: evolutionKey(found.slug ?? ''),
      traits: found.traits ?? [],
    };
  }
  const sub = named(race.subraces, row.origin);
  if (!sub) return { error: `sub-raça "${row.origin}" não encontrada.` };
  return {
    race,
    subrace: sub.slug,
    traits: sub.traits ?? [],
    grants: sub.creationGrants,
  };
}

/** The entries of `creationGrants` labelled with this trait. */
const grantsOfTrait = (grants: string | undefined, trait: string) =>
  (grants ?? '')
    .split(',')
    .map((part) => part.trim())
    .filter((part) => parseCreationGrants(part)[0]?.label === trait)
    .join(', ');

export interface IBoundMatrix {
  rows: IHybridRow[];
  errors: string[];
}

/**
 * Binds the document rows to the races and merges the metadata. `errors`
 * covers orphan rows and metadata that points nowhere.
 */
export function bindMatrix(
  doc: IDocRow[],
  races: IMatrixRace[],
  meta: IMatrixMeta
): IBoundMatrix {
  const errors: string[] = [];
  const rows: IHybridRow[] = [];
  const byId = new Map<string, IHybridRow>();

  for (const item of doc) {
    const place = locate(item, races);
    if (!place.race) {
      errors.push(`${item.id}: ${place.error}`);
      continue;
    }
    if (!place.traits.some((t) => t.name === item.trait)) {
      errors.push(
        `${item.id}: órfã, "${item.trait}" não está em ${place.race.slug}${place.subrace ? `/${place.subrace}` : ''}.`
      );
      continue;
    }
    const derived = grantsOfTrait(place.grants, item.trait);
    const row: IHybridRow = {
      id: item.id,
      race: place.race.slug,
      ...(place.subrace ? { subrace: place.subrace } : {}),
      trait: item.trait,
      cls: item.cls,
      strong: item.strong,
      ...(derived ? { grants: derived } : {}),
    };
    if (rows.some((other) => rowKey(other) === rowKey(row))) {
      errors.push(`${item.id}: habilidade classificada duas vezes.`);
      continue;
    }
    rows.push(row);
    byId.set(row.id, row);
  }

  for (const [id, extra] of Object.entries(meta.rows)) {
    const row = byId.get(id);
    if (!row) {
      errors.push(`metadados: "${id}" não é uma linha da matriz.`);
      continue;
    }
    const { requires, flags, onlySubraces, ...rest } = extra;
    Object.assign(row, rest);
    const { baseWalk } = rest;
    if (
      baseWalk !== undefined &&
      !(Number.isFinite(baseWalk) && baseWalk > 0)
    ) {
      errors.push(`${id}: deslocamento base inválido.`);
      delete row.baseWalk;
    }
    if (flags) {
      for (const flag of flags) {
        if (!FLAGS.includes(flag)) {
          errors.push(`${id}: marcação desconhecida "${flag}".`);
        }
      }
      row.flags = flags;
    }
    if (onlySubraces) {
      const race = races.find((r) => r.slug === row.race);
      for (const slug of onlySubraces) {
        if (!race?.subraces?.some((s) => s.slug === slug)) {
          errors.push(`${id}: sub-raça "${slug}" não existe.`);
        }
      }
      row.onlySubraces = onlySubraces;
    }
    if (requires) {
      row.requires = requires.flatMap<THybridRequirement>((need) => {
        if (need === 'voo' || need === 'asas') return [need];
        const base = byId.get(need);
        if (!base) {
          errors.push(`${id}: requisito "${need}" não é uma linha da matriz.`);
          return [];
        }
        const ref: IHybridTraitRef = {
          race: base.race,
          ...(base.subrace ? { subrace: base.subrace } : {}),
          name: base.trait,
        };
        return [ref];
      });
    }
  }

  return { rows, errors };
}
