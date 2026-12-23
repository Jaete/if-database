/**
 * Pure lookups and checks over the hybrid heritage matrix. No database: the
 * rows come in as arguments, so the client and the server share this code.
 */

import type { IHybridRow } from '../../db/hybridMatrix/hybridRow.d';
import type { IRaceData, IRaceTrait } from '../../db/races/race.d';

/** What the matrix needs to read from a race. */
export interface IMatrixRace {
  slug: string;
  name?: string;
  choiceRules?: IRaceData['choiceRules'];
  traits?: IRaceTrait[];
  baseOnlyTraits?: IRaceTrait[];
  subraces?: {
    slug?: string;
    name?: string;
    creationGrants?: string;
    traits?: IRaceTrait[];
  }[];
  evolutions?: { slug?: string; name?: string; traits?: IRaceTrait[] }[];
  creationGrants?: string;
}

export interface IMatrixKey {
  race: string;
  subrace?: string;
  name: string;
}

export const evolutionKey = (slug: string) => `evolucao:${slug}`;

export const matrixKey = ({ race, subrace, name }: IMatrixKey) =>
  JSON.stringify([race, subrace ?? '', name]);

export const rowKey = (row: Pick<IHybridRow, 'race' | 'subrace' | 'trait'>) =>
  matrixKey({ race: row.race, subrace: row.subrace, name: row.trait });

/** Lookup by race, sub-race and trait name, as in a sheet's trait reference. */
export function indexMatrix(rows: IHybridRow[]) {
  const byKey = new Map(rows.map((row) => [rowKey(row), row]));
  return (ref: IMatrixKey): IHybridRow | undefined => byKey.get(matrixKey(ref));
}

/** Every trait of a race, addressed the way the matrix addresses it. */
export function traitKeysOf(race: IMatrixRace): IMatrixKey[] {
  const of = (traits: IRaceTrait[] | undefined, subrace?: string) =>
    (traits ?? []).map((t) => ({
      race: race.slug,
      ...(subrace ? { subrace } : {}),
      name: t.name,
    }));
  return [
    ...of(race.traits),
    ...of(race.baseOnlyTraits),
    ...(race.subraces ?? []).flatMap((s) => of(s.traits, s.slug)),
    ...(race.evolutions ?? []).flatMap((e) =>
      of(e.traits, evolutionKey(e.slug ?? ''))
    ),
  ];
}

export interface IMatrixCheck {
  /** Rows that point to no trait. */
  orphans: IHybridRow[];
  /** Traits of pure races with no row. */
  unclassified: IMatrixKey[];
}

export function checkMatrix(
  rows: IHybridRow[],
  races: IMatrixRace[]
): IMatrixCheck {
  // A mixed race has no traits of its own: it is what the matrix serves.
  const keys = races
    .filter((race) => !race.choiceRules?.length)
    .flatMap(traitKeysOf);
  const existing = new Set(keys.map(matrixKey));
  const classified = new Set(rows.map(rowKey));
  return {
    orphans: rows.filter((row) => !existing.has(rowKey(row))),
    unclassified: keys.filter((key) => !classified.has(matrixKey(key))),
  };
}

const where = (key: IMatrixKey) =>
  key.subrace ? `${key.name} (${key.subrace})` : key.name;

/**
 * What the staff must know before `next` replaces `before`: classified traits
 * that disappear (removed or renamed) and new traits with no classification.
 * Says nothing about the classification itself.
 */
export function matrixImportWarnings(
  rows: IHybridRow[],
  before: IMatrixRace,
  next: IMatrixRace
): string[] {
  const own = rows.filter((row) => row.race === next.slug);
  if (own.length === 0) return [];
  const prior = new Set(traitKeysOf(before).map(matrixKey));
  const incoming = traitKeysOf(next);
  const kept = new Set(incoming.map(matrixKey));
  const classified = new Set(own.map(rowKey));
  return [
    ...own
      .filter((row) => prior.has(rowKey(row)) && !kept.has(rowKey(row)))
      .map(
        (row) =>
          `Herança Híbrida: "${where({ ...row, name: row.trait })}" tem classificação e some ou muda de nome. Atualize a matriz.`
      ),
    ...incoming
      .filter((key) => !prior.has(matrixKey(key)))
      .filter((key) => !classified.has(matrixKey(key)))
      .map(
        (key) =>
          `Herança Híbrida: "${where(key)}" é nova e não tem classificação. Não poderá ser comprada até entrar na matriz.`
      ),
  ];
}
