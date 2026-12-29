/** Formulário de espécie: origem de cada campo, usos, ramos e nome oculto. */
import assert from 'node:assert/strict';
import { EMPTY_SUMMON } from '../components/SummonEditForm/draft';
import {
  layeredLeaf,
  leaksOf,
  perField,
  setLeaf,
  setUseForm,
  setVariant,
  toggleUse,
  type TFormSource,
} from '../components/SummonEditForm/layers';
import type { ISummon } from '../db/summons/summon';

const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    process.exitCode = 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const draft: ISummon = {
  ...EMPTY_SUMMON,
  name: 'Bicho de teste',
  forms: [
    { id: 'a', name: 'Filhote', sheet: { stats: { str: '6' } } },
    {
      id: 'b',
      name: 'Adulto',
      sheet: { size: 'Grande' },
      monster: { id: 'x', useSheet: true },
    },
    {
      id: 'c',
      name: 'Cinzento',
      sheet: {},
      parentId: 'b',
      variant: 'mutation',
      hidden: true,
    },
  ],
};
const source: TFormSource = {
  ...draft,
  monsters: {
    b: {
      slug: 'm',
      name: 'M',
      drops: [],
      sheet: { size: 'Enorme', hp: { formula: '9' } },
    },
  },
};

test('próprio cobre o Bestiário, e o resto vem de onde há', () => {
  assert.deepEqual(layeredLeaf(source, 1, 'size'), {
    value: 'Grande',
    src: 'own',
  });
  assert.equal(layeredLeaf(source, 1, 'size', undefined, true).value, 'Enorme');
  assert.equal(layeredLeaf(source, 1, 'hp').src, 'monster');
  assert.deepEqual(layeredLeaf(source, 1, 'stats.str'), {
    value: '6',
    src: 'parent',
    from: 'Filhote',
  });
});

test('só como um uso: sobrescreve e, apagado, devolve o comum', () => {
  const written = setUseForm(draft, 'animal', 'b', (o) => ({
    ...o,
    sheet: setLeaf(o.sheet ?? {}, 'size', 'Médio'),
  }));
  const over = { ...written, monsters: source.monsters };
  assert.equal(layeredLeaf(over, 1, 'size', 'animal').src, 'use');
  assert.equal(layeredLeaf(over, 1, 'size', 'animal', true).value, 'Grande');
  const erased = setUseForm(written, 'animal', 'b', (o) => ({
    ...o,
    sheet: setLeaf(o.sheet ?? {}, 'size', ''),
  }));
  assert.equal(erased.overrides, undefined);
});

test('origem por campo vale para quem descende do Bestiário', () => {
  assert.equal(perField(draft, 0), false);
  assert.equal(perField(draft, 2), true);
  assert.equal(perField(draft, 0, 'summon'), true);
});

test('usos: ausente é invocação', () => {
  assert.deepEqual(toggleUse(draft, 'animal', true).categories, [
    'summon',
    'animal',
  ]);
  assert.deepEqual(toggleUse(draft, 'summon', false).categories, []);
});

test('mudar de lugar na evolução nunca revela', () => {
  const inside: ISummon = {
    ...draft,
    forms: [
      ...draft.forms,
      {
        id: 'd',
        name: 'Ancião',
        sheet: {},
        parentId: 'c',
        variant: 'mutation',
      },
    ],
  };
  const moved = setVariant(inside, 'd', '');
  assert.equal(moved.forms[3].hidden, true);
});

test('nome oculto escrito em texto visível é apontado', () => {
  const written = { ...draft, description: 'O cinzento é raro.' };
  assert.deepEqual(leaksOf(written, 'c'), ['Descrição completa']);
  assert.deepEqual(leaksOf(written, 'a'), []);
});
