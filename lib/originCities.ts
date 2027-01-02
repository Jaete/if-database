// The 1d10 origin table of a new character sheet. Pure: the server rolls with
// it and the screens show it before the roll.

export type Sex = 'F' | 'M';

export interface IOriginCity {
  slug: string;
  name: string;
}

export interface IOriginRow {
  face: number;
  F: IOriginCity;
  M: IOriginCity;
}

export const ORIGIN_DIE = 10;

const city = (slug: string, name: string): IOriginCity => ({ slug, name });

const shared = (face: number, slug: string, name: string): IOriginRow => ({
  face,
  F: city(slug, name),
  M: city(slug, name),
});

export const ORIGIN_TABLE: readonly IOriginRow[] = [
  shared(1, 'sykar', "Sy'kar"),
  shared(2, 'luvret', 'Luvret'),
  shared(3, 'bravar', 'Bravar'),
  shared(4, 'skanglar', 'Skanglar'),
  shared(5, 'miraem', 'Miraem'),
  shared(6, 'azharam', 'Azharam'),
  shared(7, 'aetherion', 'Aetherion'),
  shared(8, 'khazduran', 'Khazduran'),
  shared(9, 'talassyr', 'Talassyr'),
  {
    face: 10,
    F: city('ilha-das-amazonas', 'Ilha das Amazonas'),
    // No fixed kingdom.
    M: city('andarilho', 'Andarilho'),
  },
];

/** The player may pick one of these instead of rolling: never the tenth face. */
export const CHOOSABLE_ORIGINS: readonly IOriginCity[] = ORIGIN_TABLE.filter(
  (row) => row.face < ORIGIN_DIE
).map((row) => row.F);

export const originForRoll = (face: number, sex: Sex): IOriginCity | null =>
  ORIGIN_TABLE.find((row) => row.face === face)?.[sex] ?? null;

export const originBySlug = (slug: unknown): IOriginCity | null =>
  ORIGIN_TABLE.flatMap((row) => [row.F, row.M]).find((c) => c.slug === slug) ??
  null;
