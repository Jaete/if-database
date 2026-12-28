import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  speedInArmor,
  wornArmorWeight,
  type ArmorWeight,
} from '../lib/speedConditions';
import type { Equipment } from '../lib/sheetItems';

const snapshot = (categoryKey: string, extra = {}, kind = 'armor') => ({
  name: 'Item',
  slug: 'item',
  kind,
  categoryKey,
  extra,
  packSize: null,
});
const torso = (category: string, extra = {}) =>
  ({
    torso: { itemId: 'a', refine: 0, snapshot: snapshot(category, extra) },
  }) as unknown as Equipment;
const wings = {
  name: 'Voo Moogle',
  description:
    'O Pompelin possui deslocamento aéreo de 9 m por meio de suas asas naturais. Não pode utilizar esse deslocamento aéreo enquanto estiver usando armadura média ou pesada.',
};
const hover = {
  name: 'Levitação Feérica',
  description:
    'O Feltrin possui deslocamento aéreo de 12 m por levitação mágica. O deslocamento aéreo não pode ser utilizado enquanto estiver usando armadura média ou pesada.',
};
const bird = {
  name: 'Locomoção Aviária',
  description:
    '- Aviano Alado: deslocamento aéreo de 9 m, indisponível enquanto utilizar armadura média ou pesada. - Aviano Terrestre: deslocamento terrestre de 12 m, em substituição aos 9 m de base.',
};
const fairy = {
  name: 'Voo Feérico',
  description:
    'As Fadas que possuem asas funcionais dispõem de deslocamento aéreo de 9 m.',
};
const swift = {
  name: 'Passos Velozes',
  description:
    'A Velórida possui deslocamento terrestre de 12 m enquanto não estiver sobrecarregada ou utilizando armadura pesada. Se estiver sobrecarregada ou utilizando armadura pesada, seu deslocamento base passa a ser de 9 m, antes da aplicação das demais penalidades.',
};

test('the worn armor weight comes from its category', () => {
  assert.equal(wornArmorWeight(torso('t18:armaduras-pesadas')), 'heavy');
  assert.equal(wornArmorWeight(torso('t18:armaduras-medias')), 'medium');
  assert.equal(wornArmorWeight(torso('t18:armaduras-leves')), 'light');
  assert.equal(wornArmorWeight(torso('t18:vestimentas-e-robes')), null);
  assert.equal(wornArmorWeight({}), null);
});

test('medium or heavy armor grounds the wings that say so', () => {
  for (const [trait, fly] of [
    [wings, 9],
    [hover, 12],
    [bird, 9],
  ] as const) {
    const speed = { walk: 6, fly };
    for (const armor of ['medium', 'heavy'] as const) {
      const out = speedInArmor(speed, [trait], armor);
      assert.deepEqual(out.speed, { walk: 6 }, trait.name);
      assert.equal(out.reasons.length, 1);
    }
    for (const armor of [null, 'light'] as const) {
      const out = speedInArmor(speed, [trait], armor);
      assert.deepEqual(out, { speed, reasons: [] });
    }
  }
});

test('a free flight, a set number and the walking bird are not touched', () => {
  const run = (speed: object, ...traits: (typeof wings)[]) =>
    speedInArmor(speed, traits, 'heavy').speed;
  assert.deepEqual(run({ walk: 6, fly: 9 }, fairy), { walk: 6, fly: 9 });
  assert.deepEqual(run({ walk: 6, fly: 12 }, hover, fairy), {
    walk: 6,
    fly: 9,
  });
  assert.deepEqual(run({ walk: 6, fly: 20 }, wings), { walk: 6, fly: 20 });
  assert.deepEqual(run({ walk: 12 }, bird), { walk: 12 });
});

test('Passos Velozes: only heavy armor brings 12 m to 9 m', () => {
  const run = (armor: ArmorWeight | null, walk = 12) =>
    speedInArmor({ walk }, [swift], armor);
  assert.deepEqual(run('heavy'), {
    speed: { walk: 9 },
    reasons: ['reduzida: armadura pesada'],
  });
  assert.equal(run('medium').speed.walk, 12);
  assert.equal(run(null).speed.walk, 12);
  assert.equal(run('heavy', 15).speed.walk, 15);
});
