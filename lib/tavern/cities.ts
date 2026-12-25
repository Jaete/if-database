// Which tavern a sheet is at, read from its free-text location
// (lib/sheetLocation). Pure: safe anywhere.
import { ORIGIN_TABLE, type IOriginCity } from '../originCities';
import { cleanLocation } from '../sheetLocation';

// "Andarilho" is an origin without a kingdom, so it has no tavern.
const NOT_A_PLACE = 'andarilho';

export const TAVERN_CITIES: readonly IOriginCity[] = [
  ...new Map(
    ORIGIN_TABLE.flatMap((row) => [row.F, row.M])
      .filter((city) => city.slug !== NOT_A_PLACE)
      .map((city) => [city.slug, city])
  ).values(),
];

// Case, extra spaces and apostrophes don't matter: "sykar" is "Sy'kar".
const normalize = (value: unknown): string =>
  cleanLocation(value).replace(/['’]/g, '').replace(/\s+/g, ' ').toLowerCase();

// Places without a tavern of their own that use another city's.
const BORROWED: Record<string, string> = { 'torre amarela': 'sykar' };

/** The city whose tavern serves this location, or null. The whole text must be the place. */
export function tavernCityFor(location: unknown): IOriginCity | null {
  const text = normalize(location);
  return (
    TAVERN_CITIES.find(
      (city) => city.slug === BORROWED[text] || normalize(city.name) === text
    ) ?? null
  );
}
