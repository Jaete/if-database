import type {
  IEvolution,
  IRaceData,
  IRaceLineage,
  IRaceTrait,
  ISubrace,
} from '../../db/races/race.d';
import type { ICitizenRaceChoice } from '../../db/citizens/citizen.d';
import { originEntries } from '../hybrid/origins';

/** What the diff and the orphan check read from a race (stored or incoming). */
export type TRaceShape = Partial<
  Omit<IRaceData, 'subraces' | 'evolutions' | 'lineages'>
> & {
  slug: string;
  subraces?: Partial<ISubrace>[];
  evolutions?: Partial<IEvolution>[];
  lineages?: Partial<IRaceLineage>[];
};

export interface IListDiff {
  added: string[];
  removed: string[];
  changed: string[];
  same: string[];
}

export interface IRaceDiff {
  /** Shared (profile) fields whose value changed, by field name. */
  fields: string[];
  /** Race-level traits (common and base-only). */
  traits: { added: string[]; removed: string[]; changed: string[] };
  subraces: IListDiff;
  evolutions: IListDiff;
  lineages: IListDiff;
}

export interface IRemovedItem {
  slug: string;
  name: string;
}

export interface IRemovedTrait {
  where: string;
  name: string;
}

// Not compared as "shared fields": handled apart or never replaced.
const SKIP_FIELDS = new Set([
  '_id',
  '__v',
  'slug',
  'images',
  'summary',
  'traits',
  'baseOnlyTraits',
  'subraces',
  'evolutions',
  'lineages',
  'createdAt',
  'updatedAt',
  'importedAt',
  'warnings',
]);

const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, v) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
          a < b ? -1 : 1
        )
      );
    }
    return v;
  });

// Empty and missing are the same thing for the diff.
const norm = (value: unknown) => {
  if (value === undefined || value === null || value === '') return '';
  if (Array.isArray(value) && value.length === 0) return '';
  return stable(value);
};

/** Same value for the diff's purposes (empty and missing are equal). */
export const sameValue = (a: unknown, b: unknown) => norm(a) === norm(b);

const withoutImage = <T extends object>(item: T) => {
  const { image: _image, ...rest } = item as T & { image?: unknown };
  void _image;
  return rest;
};

function listDiff<T extends { slug?: string }>(
  before: T[] | undefined,
  after: T[] | undefined,
  compare: (item: T) => unknown = (item) => item
): IListDiff {
  const old = new Map((before ?? []).map((i) => [i.slug ?? '', i]));
  const next = new Map((after ?? []).map((i) => [i.slug ?? '', i]));
  const out: IListDiff = { added: [], removed: [], changed: [], same: [] };
  for (const [slug, item] of next) {
    const prior = old.get(slug);
    if (!prior) out.added.push(slug);
    else if (norm(compare(prior)) === norm(compare(item))) out.same.push(slug);
    else out.changed.push(slug);
  }
  for (const slug of old.keys()) if (!next.has(slug)) out.removed.push(slug);
  return out;
}

const traitsOf = (race: TRaceShape) => [
  ...(race.traits ?? []),
  ...(race.baseOnlyTraits ?? []),
];

function traitDiff(before: IRaceTrait[], after: IRaceTrait[]) {
  const old = new Map(before.map((t) => [t.name, t]));
  const next = new Map(after.map((t) => [t.name, t]));
  const added = [...next.keys()].filter((n) => !old.has(n));
  const removed = [...old.keys()].filter((n) => !next.has(n));
  const changed = [...next.keys()].filter(
    (n) => old.has(n) && norm(old.get(n)) !== norm(next.get(n))
  );
  return { added, removed, changed };
}

/** What changes when `next` replaces `existing` (images are not compared). */
export function diffRaces(existing: TRaceShape, next: TRaceShape): IRaceDiff {
  const keys = new Set([...Object.keys(existing), ...Object.keys(next)]);
  const fields = [...keys].filter(
    (key) =>
      !SKIP_FIELDS.has(key) &&
      norm((existing as Record<string, unknown>)[key]) !==
        norm((next as Record<string, unknown>)[key])
  );
  return {
    fields: fields.sort(),
    traits: traitDiff(traitsOf(existing), traitsOf(next)),
    subraces: listDiff(existing.subraces, next.subraces, withoutImage),
    evolutions: listDiff(existing.evolutions, next.evolutions, withoutImage),
    lineages: listDiff(existing.lineages, next.lineages),
  };
}

const nameOf = (
  items: { slug?: string; name?: string }[] | undefined,
  slug: string
) => items?.find((i) => i.slug === slug)?.name ?? slug;

export const removedItems = (
  existing: TRaceShape,
  diff: IRaceDiff
): {
  subraces: IRemovedItem[];
  evolutions: IRemovedItem[];
  lineages: IRemovedItem[];
} => ({
  subraces: diff.subraces.removed.map((slug) => ({
    slug,
    name: nameOf(existing.subraces, slug),
  })),
  evolutions: diff.evolutions.removed.map((slug) => ({
    slug,
    name: nameOf(existing.evolutions, slug),
  })),
  lineages: diff.lineages.removed.map((slug) => ({
    slug,
    name: nameOf(existing.lineages, slug),
  })),
});

/** Traits that disappear (renamed or dropped), in the race and in kept sub-races/evolutions. */
export function removedTraits(
  existing: TRaceShape,
  next: TRaceShape
): IRemovedTrait[] {
  const out: IRemovedTrait[] = [];
  const add = (where: string, before: IRaceTrait[], after: IRaceTrait[]) => {
    const kept = new Set(after.map((t) => t.name));
    for (const t of before)
      if (!kept.has(t.name)) out.push({ where, name: t.name });
  };
  add('race', traitsOf(existing), traitsOf(next));
  for (const [prefix, before, after] of [
    ['sub', existing.subraces, next.subraces],
    ['evo', existing.evolutions, next.evolutions],
  ] as const) {
    for (const item of before ?? []) {
      const match = (after as Partial<ISubrace>[] | undefined)?.find(
        (i) => i.slug === item.slug
      );
      if (match)
        add(`${prefix}:${item.slug}`, item.traits ?? [], match.traits ?? []);
    }
  }
  return out;
}

export interface ISheetRef {
  id: string;
  name: string;
  slug?: string;
  /** `direct`: the sheet's race is this one; `parent`: a Mestiço of it. */
  relation: 'direct' | 'parent';
  raceChoice?: ICitizenRaceChoice;
}

export interface IAffectedSheet {
  id: string;
  name: string;
  slug?: string;
  relation: 'direct' | 'parent';
  reasons: string[];
}

interface ITraitRefLike {
  race?: string;
  subrace?: string;
  name?: string;
}

/** Reason texts of `findAffected`; the review matches on them too. */
export const reasonOf = {
  subrace: (slug: string) => `a sub-raça "${slug}" some`,
  evolution: (slug: string) => `a evolução "${slug}" some`,
  lineage: (slug: string) => `a linhagem "${slug}" some`,
  trait: (name: string | undefined, sub?: string) =>
    sub
      ? `a habilidade "${name}" da sub-raça "${sub}" some`
      : `a habilidade "${name}" some`,
};

/** The sheets (in `sheets`) that would point to something `next` no longer has. */
export function findAffected(
  next: TRaceShape,
  sheets: ISheetRef[]
): IAffectedSheet[] {
  const subraces = new Set((next.subraces ?? []).map((s) => s.slug));
  const evolutions = new Set((next.evolutions ?? []).map((e) => e.slug));
  const lineages = new Set((next.lineages ?? []).map((l) => l.slug));

  const traitGone = (ref: ITraitRefLike): string | null => {
    if (ref.race && ref.race !== next.slug) return null;
    if (ref.subrace) {
      const sub = (next.subraces ?? []).find((s) => s.slug === ref.subrace);
      if (!sub) return reasonOf.subrace(ref.subrace);
      return (sub.traits ?? []).some((t) => t.name === ref.name)
        ? null
        : reasonOf.trait(ref.name, ref.subrace);
    }
    return traitsOf(next).some((t) => t.name === ref.name)
      ? null
      : reasonOf.trait(ref.name);
  };

  /** A staff grant may point to an evolution of the race. */
  const grantGone = (ref: ITraitRefLike): string | null => {
    const slug = ref.subrace?.startsWith('evolucao:')
      ? ref.subrace.slice('evolucao:'.length)
      : undefined;
    if (slug === undefined) return traitGone(ref);
    const evolution = (next.evolutions ?? []).find((e) => e.slug === slug);
    if (!evolution) return reasonOf.evolution(slug);
    return (evolution.traits ?? []).some((t) => t.name === ref.name)
      ? null
      : reasonOf.trait(ref.name);
  };

  const out: IAffectedSheet[] = [];
  for (const sheet of sheets) {
    const choice = sheet.raceChoice;
    if (!choice) continue;
    const reasons: string[] = [];
    if (sheet.relation === 'direct') {
      if (choice.subrace && !subraces.has(choice.subrace))
        reasons.push(reasonOf.subrace(choice.subrace));
      if (choice.evolution && !evolutions.has(choice.evolution))
        reasons.push(reasonOf.evolution(choice.evolution));
      if (choice.lineage && !lineages.has(choice.lineage))
        reasons.push(reasonOf.lineage(choice.lineage));
      for (const opt of choice.traitOptions ?? []) {
        const gone = opt?.ref ? traitGone(opt.ref) : null;
        if (gone && (!opt.ref.race || opt.ref.race === next.slug))
          reasons.push(gone);
      }
    }
    if (
      sheet.relation === 'parent' ||
      (choice.parents ?? []).includes(next.slug)
    ) {
      for (const ref of choice.hybridTraits ?? []) {
        if (ref?.race !== next.slug) continue;
        const gone = traitGone(ref);
        if (gone) reasons.push(gone);
      }
      if (sheet.relation === 'parent') {
        for (const opt of choice.traitOptions ?? []) {
          if (opt?.ref?.race !== next.slug) continue;
          const gone = traitGone(opt.ref);
          if (gone) reasons.push(gone);
        }
      }
    }
    for (const picked of originEntries(choice)) {
      if (picked.race !== next.slug) continue;
      if (picked.subrace && !subraces.has(picked.subrace))
        reasons.push(reasonOf.subrace(picked.subrace));
      if (picked.lineage && !lineages.has(picked.lineage))
        reasons.push(reasonOf.lineage(picked.lineage));
    }
    for (const ref of choice.staffTraits ?? []) {
      if (ref?.race !== next.slug) continue;
      const gone = grantGone(ref);
      if (gone) reasons.push(gone);
    }
    const unique = [...new Set(reasons)];
    if (unique.length) {
      out.push({
        id: sheet.id,
        name: sheet.name,
        slug: sheet.slug,
        relation: sheet.relation,
        reasons: unique,
      });
    }
  }
  return out;
}
