// No 'use server': server-only, it reads the confidential matrix. The client
// only ever gets what `hybridClientView` lets through.

import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import type { IRaceCatalogEntry } from '../db/races/race.d';
import {
  evaluateHybrid,
  hybridPointsOf,
  type IHybridResult,
} from '../lib/hybrid/rules';
import {
  hybridLanguages,
  hybridSpeed,
  hybridSpeedIssue,
  racialGrantsFor,
  type IHybridBook,
} from '../lib/hybrid/sheet';
import { isMixed, type ISpeedSpec } from '../lib/raceRules';
import type { IHybridContext } from '../lib/hybrid/client';
import { getHybridRows } from './hybridMatrix.service';
import { getRaceCatalog } from './race.service';

export interface IHybridEval {
  result: IHybridResult;
  book: IHybridBook;
}

/**
 * The evaluation of a mixed choice with its matrix rows loaded. `undefined`
 * for a pure race and while the point-based heritage is dormant: then nothing
 * is read and the previous rules apply.
 */
export async function loadHybrid(
  race: IRaceCatalogEntry | null | undefined,
  choice: ICitizenRaceChoice | undefined,
  known?: Map<string, IRaceCatalogEntry>
): Promise<IHybridEval | undefined> {
  if (!race || !isMixed(race)) return undefined;
  const points = hybridPointsOf(race);
  if (points === null) return undefined;
  const slugs = [
    ...new Set([
      ...(choice?.parents ?? []),
      ...(choice?.staffTraits ?? []).map((ref) => ref.race),
    ]),
  ];
  const races =
    known ??
    new Map(
      (await getRaceCatalog({ slug: { $in: slugs } })).map((r) => [r.slug, r])
    );
  const book: IHybridBook = { races, rows: await getHybridRows(slugs) };
  return { result: evaluateHybrid({ choice, ...book, points }), book };
}

/**
 * What the browser gets: cost, eligibility and requirements, plus what the
 * character already has. Never the matrix rows themselves.
 */
export function hybridClientView(
  race: IRaceCatalogEntry,
  choice: ICitizenRaceChoice | undefined,
  { result, book }: IHybridEval,
  staffSpeed?: ISpeedSpec | null
): IHybridContext {
  const speedIssue = hybridSpeedIssue(result, book.rows, staffSpeed);
  return {
    points: result.points,
    spent: result.spent,
    origins: result.origins.map((o) => ({
      key: o.key,
      slug: o.race.slug,
      ...(o.subrace ? { subrace: o.subrace } : {}),
      ...(o.lineage ? { lineage: o.lineage } : {}),
      dominant: o.dominant,
    })),
    grantEntries: racialGrantsFor(race, choice, book),
    speed: hybridSpeed(result, book.rows, staffSpeed),
    languages: hybridLanguages(result),
    traits: result.traits.map((t) => ({
      ref: t.ref,
      ...(t.origin ? { origin: t.origin } : {}),
      via: t.via,
      effective: t.effective,
      pendingAnatomy: t.pendingAnatomy,
    })),
    offers: result.offers.map((offer) => {
      const requires = offer.row?.requires?.map((need) =>
        typeof need === 'string' ? need : need.name
      );
      return {
        ref: offer.ref,
        origin: offer.origin,
        dominant: offer.dominant,
        cost: offer.cost,
        ...(offer.blocked ? { blocked: offer.blocked } : {}),
        bought: offer.bought,
        ...(requires?.length ? { requires } : {}),
      };
    }),
    issues: speedIssue ? [...result.issues, speedIssue] : result.issues,
  };
}
