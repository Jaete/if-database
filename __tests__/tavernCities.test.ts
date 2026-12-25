/** Location text to tavern city. Pure: `npx tsx __tests__/tavernCities.test.ts`. */
import assert from 'node:assert/strict';
import { TAVERN_CITIES, tavernCityFor } from '../lib/tavern/cities';

for (const city of TAVERN_CITIES) {
  assert.equal(tavernCityFor(city.name)?.slug, city.slug, city.name);
}
assert.equal(TAVERN_CITIES.length, 10);

for (const text of ["  SY'KAR ", 'Sy’kar', 'sykar', 'Torre  Amarela']) {
  assert.equal(tavernCityFor(text)?.slug, 'sykar', text);
}
assert.equal(tavernCityFor(' ilha  das AMAZONAS ')?.slug, 'ilha-das-amazonas');

for (const text of [
  '',
  '   ',
  'Andarilho',
  'Perto de Luvret',
  'Torre',
  undefined,
  null,
  7,
]) {
  assert.equal(tavernCityFor(text), null, String(text));
}

console.log('  ok  tavern cities');
