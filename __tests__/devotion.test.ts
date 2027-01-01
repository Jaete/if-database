/** Run: npx tsx __tests__/devotion.test.ts */
import assert from 'node:assert/strict';
import { findDevotionDeity } from '../lib/pantheon/devotion';

const deities = [{ name: 'Bahamut' }, { name: "Nald'thal" }, { name: 'Etro' }];
const find = (value?: string) => findDevotionDeity(value, deities)?.name;

assert.equal(find('Etro'), 'Etro');
assert.equal(find('  bahamut '), 'Bahamut');
assert.equal(find('Bahamut, o Deus Dragão'), 'Bahamut');
assert.equal(find('Bahamut (devoto)'), 'Bahamut');
assert.equal(find('Etro - por juramento'), 'Etro');
assert.equal(find("Nald'thal"), "Nald'thal");
assert.equal(find('Naldthal'), "Nald'thal");
assert.equal(find('Os antigos'), undefined);
assert.equal(find('--'), undefined);
assert.equal(find(''), undefined);
assert.equal(find(undefined), undefined);

console.log('devotion: ok');
