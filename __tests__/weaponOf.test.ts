import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildSnapshot } from '../lib/sheetItems';
import { weaponOf } from '../services/itemImport.service';
import type { IParsedItem } from '../services/itemTopic.service';

const damage = {
  count: 1,
  die: 8,
  bonus: 1,
  type: 'Cortante',
  raw: 'x',
  abilities: [],
};
const base = { damage, extra: {}, range: null } as unknown as IParsedItem;

test('weaponOf: sem 2ª forma não ganha a chave twoHand', () => {
  const w = weaponOf(base, undefined);
  assert.ok(w && !('twoHand' in w));
});

test('weaponOf: com 2ª forma grava twoHand', () => {
  const two = { ...damage, die: 10, bonus: 0 };
  const w = weaponOf({ ...base, twoHandDamage: two }, undefined);
  assert.deepEqual(w?.twoHand, two);
});

test('o retrato da cópia equipada leva weapon.twoHand', () => {
  const two = { ...damage, die: 10, bonus: 0 };
  const weapon = weaponOf({ ...base, twoHandDamage: two }, undefined);
  const snap = buildSnapshot(
    {
      name: 'x',
      slug: 'x',
      kind: 'weapon',
      slots: [],
      properties: [],
      extra: {},
      notes: [],
      effects: [],
      weapon,
    } as never,
    null,
    []
  );
  assert.deepEqual(snap.weapon?.twoHand, two);
});
