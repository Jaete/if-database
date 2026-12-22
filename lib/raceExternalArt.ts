import type { IRaceData } from '../db/races/race.d';
import { isStoredArt } from './raceDoc/art';

/** One art that still points outside the app and the field it lives in. */
export interface IArtJob {
  /** "race" | "sub:<slug>" | "evo:<slug>", as the art route expects. */
  where: string;
  url: string;
  label: string;
}

type TArtRace = Pick<IRaceData, 'name' | 'images'> & {
  subraces: Pick<IRaceData['subraces'][number], 'name' | 'slug' | 'image'>[];
  evolutions?: Pick<
    NonNullable<IRaceData['evolutions']>[number],
    'name' | 'slug' | 'image'
  >[];
};

/** Human label of a `where` ("Capa da raça", "Sub-raça Virelianos"). */
export function artLabel(where: string, race: TArtRace): string {
  if (where === 'race') return 'Capa da raça';
  const [kind, slug] = [
    where.split(':')[0],
    where.split(':').slice(1).join(':'),
  ];
  if (kind === 'sub') {
    const sub = race.subraces.find((s) => s.slug === slug);
    return `Sub-raça ${sub?.name ?? slug}`;
  }
  const evo = race.evolutions?.find((e) => e.slug === slug);
  return `Evolução ${evo?.name ?? slug}`;
}

/** The cover, sub-race and evolution arts that are not stored by the app. */
export function externalArt(race: TArtRace): IArtJob[] {
  const jobs: IArtJob[] = [];
  const add = (where: string, url?: string) => {
    if (url && !isStoredArt(url)) {
      jobs.push({ where, url, label: artLabel(where, race) });
    }
  };
  add('race', race.images[0]?.url);
  for (const s of race.subraces) add(`sub:${s.slug}`, s.image?.url);
  for (const e of race.evolutions ?? []) add(`evo:${e.slug}`, e.image?.url);
  return jobs;
}
