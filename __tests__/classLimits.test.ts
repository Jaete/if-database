/**
 * Limits of the class kit: `npx tsx __tests__/classLimits.test.ts`. Model,
 * overlay reading and validation, screen wording and the dry-run hint, over the
 * real monk document with an in-memory overlay.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import { limitExpression } from '../lib/classDoc/limits';
import { viewFromKit } from '../lib/classView/fromKit';
import { repertoireOf } from '../lib/classView/screen';
import { limitText } from '../lib/classView/usage';

const textOf = (power: { limits?: Parameters<typeof limitText>[0][] }) =>
  (power.limits ?? []).map(limitText).join('; ');

let passed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

const dir = path.join(__dirname, '..', 'novas-classes');
const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8');
const monk = JSON.parse(read('monge.overlay.json')) as IClassOverlay;
/** The real overlay with the limits taken out: each test fills its own. */
const base: IClassOverlay = {
  ...monk,
  powers: monk.powers?.map((entry) => ({ ...entry, limits: undefined })),
};
const source = read(base.document!);

type TEntry = NonNullable<IClassOverlay['powers']>[number];

const build = (...entries: unknown[]) =>
  buildClassDoc(source, {
    ...base,
    powers: [...(base.powers ?? []), ...(entries as TEntry[])],
  });

const errors = (...entries: unknown[]) =>
  build(...entries)
    .issues.filter((i) => i.level === 'error')
    .map((i) => i.message);

const strikes = {
  ref: 'power:oito-impactos',
  quote: 'acrescenta dados básicos desarmados ao dano, 1/turno próprio',
};
const fracture = 'Até dois adicionais de Oito Impactos por turno próprio';
const demolition = 'Até três adicionais por turno próprio';

const widened = {
  ...strikes,
  limits: [
    {
      max: 1,
      per: 'own-turn',
      appliesTo: 'dano adicional',
      variations: [
        { max: 2, powerRef: 'power:fratura-marcial', quote: fracture },
        {
          max: 3,
          powerRef: 'power:demolicao-dos-oito-impactos',
          when: 'durante a suprema',
          quote: demolition,
        },
      ],
    },
  ],
};

const powerOf = (result: ReturnType<typeof build>, id: string) =>
  result.kit!.powers.find((p) => p.id === id)!;

const viewOf = (result: ReturnType<typeof build>, id: string) =>
  repertoireOf(
    viewFromKit(result.kit!, { isStaff: true, selectable: true })!
  ).find((item) => item.power.id === id)!.power;

test('fixed, per part and per target in a scene', () => {
  const scene = {
    ref: 'MON-T45',
    quote: 'Uma tentativa por alvo por cena',
    limits: [{ max: 1, per: 'target-per-scene' }],
  };
  assert.deepEqual(errors(scene), []);
  assert.deepEqual(powerOf(build(scene), 'observacao-marcial').limits, [
    { max: 1, per: 'target-per-scene' },
  ]);
});

test('an ampliado limit is stored on the limited ability, by id', () => {
  assert.deepEqual(errors(widened), []);
  const result = build(widened);
  assert.deepEqual(powerOf(result, 'oito-impactos').limits, [
    {
      max: 1,
      per: 'own-turn',
      appliesTo: 'dano adicional',
      variations: [
        { max: 2, powerId: 'fratura-marcial' },
        {
          max: 3,
          powerId: 'demolicao-dos-oito-impactos',
          when: 'durante a suprema',
        },
      ],
    },
  ]);
  assert.equal(
    textOf(viewOf(result, 'oito-impactos')),
    'Dano adicional: 1 vez no próprio turno (2 vezes com Fratura Marcial; ' +
      '3 vezes com Demolição dos Oito Impactos, durante a suprema)'
  );
});

test('a custom limit says its period and what restarts it', () => {
  const custom = {
    max: 1,
    per: 'custom',
    label: 'por assalto',
    reset: 'reinicia só em um novo assalto',
  };
  const entry = { ...strikes, limits: [custom] };
  assert.deepEqual(errors(entry), []);
  const result = build(entry);
  assert.deepEqual(powerOf(result, 'oito-impactos').limits, [custom]);
  assert.equal(
    textOf(viewOf(result, 'oito-impactos')),
    '1 vez por assalto (reinicia só em um novo assalto)'
  );
});

test('a limit that grows by level', () => {
  const byLevel = {
    ...strikes,
    limits: [
      {
        max: 1,
        per: 'own-turn',
        variations: [{ max: 2, level: 15, quote: strikes.quote }],
      },
    ],
  };
  assert.deepEqual(errors(byLevel), []);
  assert.equal(
    textOf(viewOf(build(byLevel), 'oito-impactos')),
    '1 vez no próprio turno (2 vezes a partir do nível 15)'
  );
});

test('the overlay replaces the limits read, and [] removes them', () => {
  const ref = 'power:demolicao-dos-oito-impactos';
  const quote = demolition;
  const swapped = build({ ref, quote, limits: [{ max: 2, per: 'scene' }] });
  assert.deepEqual(powerOf(swapped, 'demolicao-dos-oito-impactos').limits, [
    { max: 2, per: 'scene' },
  ]);
  const removed = build({ ref, quote, limits: [] });
  assert.equal(
    powerOf(removed, 'demolicao-dos-oito-impactos').limits,
    undefined
  );
});

test('bad entries are issues, and nothing of the list is taken', () => {
  const bad = (limit: unknown, message: RegExp) => {
    const entry = { ...strikes, limits: [limit] };
    assert.match(errors(entry).join(' | '), message);
    assert.equal(powerOf(build(entry), 'oito-impactos').limits, undefined);
  };
  const one = { max: 1, per: 'own-turn' };
  const vary = (v: object) => ({ ...one, variations: [v] });
  const quote = fracture;
  bad({ ...one, max: 0 }, /max/);
  bad({ ...one, per: 'dia' }, /desconhecido/);
  bad({ ...one, appliesTo: ' ' }, /appliesTo/);
  bad({ ...one, per: 'custom', label: 'por assalto' }, /precisa de "label"/);
  bad({ ...one, reset: 'x' }, /só valem no limite "custom"/);
  bad({ ...one, scope: 'x' }, /Campo desconhecido em "limits": "scope"/);
  bad({ ...one, variations: [] }, /não vazia/);
  bad(null, /objeto/);
  bad(vary({ max: 2, powerRef: 'power:nada', quote }), /não existe/);
  bad(vary({ max: 2, quote: strikes.quote }), /precisa de/);
  bad(vary({ max: 2, level: 30, quote: strikes.quote }), /1 a 20/);
  bad(vary({ max: 2, powerRef: strikes.ref, quote: strikes.quote }), /própria/);
  bad(vary({ max: 2, level: 5 }), /Trecho citado/);
  // The quote of a variation is read from the ability that widens it.
  bad(
    vary({ max: 2, powerRef: 'power:fratura-marcial', quote: strikes.quote }),
    /não está em "Fratura Marcial"/
  );
  assert.match(
    errors({ ...strikes, limits: 'uma' }).join(),
    /precisa ser uma lista/
  );
});

test('the dry run hints at frequencies with no limits', () => {
  const hinted = build().limitHints.find((h) => h.id === 'oito-impactos')!;
  assert.equal(hinted.target, 'power:oito-impactos');
  assert.match(hinted.excerpt, /1\/turno próprio/);
  const filled = build(widened).limitHints;
  assert.ok(!filled.some((h) => h.id === 'oito-impactos'));

  const has = (description: string) =>
    !!limitExpression({ tags: [], description } as never);
  assert.ok(has('Uma tentativa por alvo por cena.'));
  assert.ok(has('No máximo um selo por rodada.'));
  assert.ok(has('Duas vezes por combate.'));
  assert.ok(has('1 PC, 1/ativação do Balanço.'));
  assert.ok(!has('Ataca até 3 alvos e recupera 1 PC/tentativa.'));
});

console.log(`\n${passed} tests passed`);
