/**
 * How an ability is used: wording, grouping, filter and the structured staff
 * edits. Pure: `npx tsx __tests__/classUsage.test.ts`. Made-up classes only.
 */
import assert from 'node:assert/strict';
import {
  applyKitEdits,
  classifyKitEdits,
  documentValue,
  KitEditError,
  matchesDocument,
  revertsWith,
  validateKitEdit,
  type IKitEditValue,
} from '../lib/classKitEdits';
import { planKitPublish } from '../lib/classKitEdits/publish';
import {
  changedFields,
  editLabel,
  targetValues,
} from '../lib/classKitEdits/screen';
import { serializeUsage } from '../lib/classKitEdits/usage';
import {
  draftUsage,
  draftValues,
  toDraft,
  usageValueText,
} from '../lib/classKitEdits/usageForm';
import type { IClassKit } from '../db/classes/classKit.d';
import { publishedKit } from '../lib/classPublish';
import { viewFromKit } from '../lib/classView/fromKit';
import { groupsByKind, hasKind, repertoireOf } from '../lib/classView/screen';
import {
  kindsOf,
  labelOf,
  limitText,
  partsOf,
  primaryKind,
  watchOf,
  type IPowerUsage,
} from '../lib/classView/usage';
import { bordado } from './helpers/testKit';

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

const twoParts: IPowerUsage = {
  activations: [
    { kind: 'passive' },
    { kind: 'bonus', note: 'troca', trigger: 'quando errar' },
  ],
  activationMode: 'and',
};

test('label: several kinds, the spending one first', () => {
  assert.equal(labelOf(twoParts).text, 'Ação Bônus e Passiva');
  assert.equal(
    labelOf({ activations: [{ kind: 'reaction' }, { kind: 'conditional' }] })
      .text,
    'Reação ou Condicional'
  );
  assert.equal(primaryKind(twoParts), 'bonus');
  assert.deepEqual(kindsOf(twoParts), ['bonus', 'passive']);
});

test('label: combined, varies, feature and nothing at all', () => {
  assert.equal(
    labelOf({
      activations: [{ kind: 'combined', resources: ['movement', 'standard'] }],
    }).text,
    'Movimentação + Ação Padrão'
  );
  const varies = {
    activations: [{ kind: 'reaction' as const }],
    activationVariesBy: 'divindade',
  };
  assert.equal(labelOf(varies).text, 'Varia por divindade');
  assert.equal(primaryKind(varies), 'varies');
  assert.deepEqual(kindsOf(varies), ['reaction', 'varies']);
  assert.equal(labelOf({ activationVariesBy: '' }).text, 'Varia');
  assert.equal(labelOf({ feature: true }).text, 'Característica');
  assert.deepEqual(labelOf({}), { text: '', marks: [] });
  assert.equal(
    labelOf({ activations: [{ kind: 'combined' }] }).text,
    'Ação Combinada'
  );
});

test('an old kit falls back to `type`, a stated empty list does not', () => {
  const old = { actionType: 'Passiva (escolha)' };
  assert.equal(labelOf(old).text, 'Passiva (escolha)');
  assert.deepEqual(kindsOf(old), ['passive']);
  assert.deepEqual(kindsOf({ actionType: 'Ação Bônus gratuita' }), ['bonus']);
  assert.deepEqual(kindsOf({ actionType: 'Recurso exclusivo' }), ['feature']);
  assert.deepEqual(kindsOf({ actionType: 'Algo novo' }), []);
  assert.equal(partsOf({ actionType: 'Algo novo' }).parts[0].name, 'Algo novo');
  const emptied = { actionType: 'Passiva', activations: [] };
  assert.equal(labelOf(emptied).text, '');
  assert.deepEqual(kindsOf(emptied), []);
});

test('the trigger shows only when the player decides something', () => {
  assert.equal(
    watchOf({ activations: [{ kind: 'passive' }], trigger: 'ao cair' }),
    undefined
  );
  assert.deepEqual(
    watchOf({ activations: [{ kind: 'reaction' }], trigger: 'ao cair' }),
    { label: 'Gatilho', text: 'ao cair' }
  );
  assert.deepEqual(watchOf(twoParts), {
    label: 'Gatilho',
    text: 'quando errar',
  });
  assert.equal(watchOf({ feature: true, trigger: 'x' }), undefined);
});

test('limits: variations, custom and incomplete, never "undefined"', () => {
  assert.equal(
    limitText({
      max: 1,
      per: 'own-turn',
      appliesTo: 'dano adicional',
      variations: [{ max: 2, level: 15 }],
    }),
    'Dano adicional: 1 vez no próprio turno (2 vezes a partir do nível 15)'
  );
  assert.equal(limitText({ max: 1, per: 'custom' }), '1 vez');
  assert.equal(
    limitText({ max: 2, per: 'custom', reset: 'reinicia depois' }),
    '2 vezes (reinicia depois)'
  );
});

const draft = bordado('bordadeiro', 'Bordadeiro');
Object.assign(draft.powers[0], {
  type: 'Ação Bônus',
  costs: [{ text: '2 PC', resource: 'PC', amount: 2 }],
});
const base = publishedKit(draft);
const id = base.powers[0].id;
const target = `power:${id}`;
const key = (field: string) => ({ target, field });
const viewOf = (kit = base) =>
  viewFromKit(kit, { isStaff: true, selectable: true })!;
const itemOf = (kit = base) =>
  repertoireOf(viewOf(kit)).find((i) => i.power.id === id)!;

test('filter finds by any kind; grouping lists each ability once', () => {
  const { kit } = applyKitEdits(base, [
    {
      ...key('activations'),
      value: serializeUsage('activations', twoParts.activations),
    },
    { ...key('activationMode'), value: 'and' },
  ]);
  const item = itemOf(kit);
  assert.ok(hasKind(item, 'passive') && hasKind(item, 'bonus'));
  assert.ok(!hasKind(item, 'reaction'));
  assert.ok(hasKind(item, ''));
  const groups = groupsByKind(repertoireOf(viewOf(kit)));
  const holding = groups.filter((g) => g.items.some((i) => i.power.id === id));
  assert.deepEqual(
    holding.map((g) => g.id),
    ['bonus']
  );
});

const refuse = (field: string, value: unknown) =>
  assert.throws(() => validateKitEdit(base, key(field), value), KitEditError);

test('the server checks the shape, never the rule', () => {
  refuse('activations', 'x');
  refuse('activations', '{"kind":"bonus"}');
  refuse('activations', '[{"kind":"magia"}]');
  refuse('activations', '[{"kind":"bonus","html":"x"}]');
  refuse('activations', '[{"kind":"bonus","__proto__":{}}]');
  refuse('activations', '[{"kind":"combined","resources":["mana"]}]');
  refuse('activationMode', 'xor');
  refuse('feature', '"sim"');
  refuse('limits', '[{"max":0,"per":"turn"}]');
  refuse('limits', '[{"max":1,"per":"week"}]');
  refuse('costs', '[{"text":1}]');
  refuse('trigger', 7);
  refuse('trigger', 'x'.repeat(501));
  // Odd rules are the staff's to state.
  for (const value of [
    '[{"kind":"combined","resources":[]}]',
    '[{"kind":"passive"},{"kind":"passive"}]',
    '[]',
  ]) {
    assert.equal(validateKitEdit(base, key('activations'), value), value);
  }
  assert.equal(
    validateKitEdit(base, key('limits'), '[{"per":"custom","max":1}]'),
    '[{"max":1,"per":"custom"}]'
  );
  assert.equal(validateKitEdit(base, key('limits'), '[]'), '');
  assert.equal(
    validateKitEdit(base, key('trigger'), '  <b>ao\ncair</b> '),
    '<b>ao cair</b>'
  );
});

test('applies over the document and a revert brings it back', () => {
  const edits = [
    { ...key('activations'), value: '[{"kind":"reaction"}]' },
    { ...key('trigger'), value: 'ao cair' },
    { ...key('limits'), value: '[{"max":1,"per":"combat"}]' },
    { ...key('costs'), value: '[{"text":"5 PC"}]' },
    { ...key('activationVariesBy'), value: '""' },
    { ...key('summary'), value: 'Curto.' },
  ];
  const before = JSON.stringify(base);
  const { kit, orphans } = applyKitEdits(base, edits);
  assert.deepEqual(orphans, []);
  assert.equal(JSON.stringify(base), before);
  const power = kit.powers[0];
  assert.deepEqual(power.activations, [{ kind: 'reaction' }]);
  assert.equal(power.activationVariesBy, '');
  assert.deepEqual(power.costs, [{ text: '5 PC' }]);
  assert.equal(itemOf(kit).power.cost, '5 PC');
  for (const edit of edits) {
    assert.equal(documentValue(kit, edit), edit.value, edit.field);
    assert.ok(!matchesDocument(base, edit), edit.field);
  }
  // Without the edit, the document speaks again.
  const reverted = applyKitEdits(
    base,
    edits.filter((e) => e.field !== 'costs')
  ).kit;
  assert.deepEqual(reverted.powers[0].costs, base.powers[0].costs);
  assert.ok(
    matchesDocument(base, {
      ...key('costs'),
      value: documentValue(base, key('costs')),
    })
  );
  assert.deepEqual(
    classifyKitEdits(base, base, edits).map((r) => r.fate),
    edits.map(() => 'kept')
  );
});

/** The document with these usage fields on its first ability. */
const documentWith = (usage: Partial<IClassKit['powers'][number]>) => {
  const next = bordado('bordadeiro', 'Bordadeiro');
  Object.assign(next.powers[0], usage);
  return next;
};
const republish = (
  old: IClassKit,
  next: IClassKit,
  kitEdits: IKitEditValue[]
) => planKitPublish(next, { kitBase: publishedKit(old), kitEdits });
const shown = (kit: IClassKit) => labelOf(itemOf(kit).power).text;
const asReaction = [{ ...key('activations'), value: '[{"kind":"reaction"}]' }];

test('a reimport does not cover the activation the staff chose', () => {
  const old = documentWith({ type: 'Ação Bônus' });
  for (const [usage, field] of [
    [{ feature: true }, 'feature'],
    [{ activationVariesBy: 'perfil' }, 'activationVariesBy'],
  ] as const) {
    const next = documentWith({ type: 'Ação Bônus', ...usage });
    const plan = republish(old, next, asReaction);
    assert.equal(shown(plan.kit), 'Reação', field);
    assert.deepEqual(
      plan.report.map((r) => [r.edit.field, r.fate]),
      [
        ['activations', 'kept'],
        [field, 'changed'],
      ]
    );
    // And the next one keeps it too.
    const again = republish(next, next, plan.edits);
    assert.equal(shown(again.kit), 'Reação', field);
    assert.deepEqual(again.edits, plan.edits);
  }
});

test('a structured ability keeps what the staff saw around their change', () => {
  const old = documentWith({
    activations: [{ kind: 'bonus' }, { kind: 'passive' }],
    activationMode: 'and',
  });
  const edits = [
    {
      ...key('activations'),
      value: '[{"kind":"reaction"},{"kind":"free"}]',
    },
  ];
  const seen = shown(applyKitEdits(publishedKit(old), edits).kit);
  for (const usage of [
    { activationMode: 'or' },
    { feature: true, activations: undefined, activationMode: undefined },
    { activationVariesBy: 'perfil', activationMode: undefined },
  ] as const) {
    const next = documentWith({ activations: [{ kind: 'bonus' }], ...usage });
    assert.equal(shown(republish(old, next, edits).kit), seen);
  }
});

test('one field of the activation holds the others; other fields do not', () => {
  const old = documentWith({
    activations: [{ kind: 'bonus' }, { kind: 'passive' }],
    activationMode: 'and',
  });
  const next = documentWith({
    activations: [{ kind: 'full' }, { kind: 'free' }],
    activationMode: 'and',
  });
  const mode = [{ ...key('activationMode'), value: 'or' }];
  assert.equal(shown(republish(old, next, mode).kit), 'Ação Bônus ou Passiva');
  const limits = [{ ...key('limits'), value: '[{"max":1,"per":"combat"}]' }];
  const plan = republish(old, next, limits);
  assert.deepEqual(plan.edits, limits);
  assert.equal(shown(plan.kit), shown(publishedKit(next)));
  // Nothing to hold once the document says what the staff chose.
  const reaction = documentWith({ activations: [{ kind: 'reaction' }] });
  assert.deepEqual(
    republish(documentWith({ type: 'Ação Bônus' }), reaction, asReaction).edits,
    []
  );
});

test('the activation goes back to the document whole', () => {
  const old = documentWith({ type: 'Ação Bônus' });
  const next = documentWith({ type: 'Ação Bônus', feature: true });
  const trigger = { ...key('trigger'), value: 'ao cair' };
  const { edits } = republish(old, next, [...asReaction, trigger]);
  for (const field of ['activations', 'feature']) {
    const rest = edits.filter((e) => !revertsWith(e, key(field)));
    assert.deepEqual(rest, [trigger], field);
    assert.equal(
      shown(applyKitEdits(publishedKit(next), rest).kit),
      'Característica'
    );
  }
  // Any other field goes back alone.
  assert.equal(edits.filter((e) => revertsWith(e, trigger)).length, 1);
});

test('the list of edits reads in words', () => {
  assert.equal(
    usageValueText('activations', '[{"kind":"bonus","trigger":"ao cair"}]'),
    'Ação Bônus (gatilho: ao cair)'
  );
  assert.equal(usageValueText('activations', ''), 'vazio');
  assert.equal(usageValueText('activationMode', 'and'), 'Partes separadas');
  assert.equal(
    usageValueText(
      'limits',
      '[{"max":1,"per":"turn","variations":[{"max":2,"powerId":"p"}]}]',
      () => 'Golpe'
    ),
    '1 vez por turno (2 vezes com Golpe)'
  );
  assert.equal(usageValueText('costs', '[{"text":"2 PC"}]'), '2 PC');
  assert.equal(usageValueText('description', 'x'), null);
  assert.match(editLabel(viewOf(), key('limits')), /· Limites$/);
});

test('the form writes only what changed', () => {
  const values = targetValues(viewOf(), target)!;
  const type = 'Ação Bônus';
  const opened = toDraft(values, type);
  assert.deepEqual(opened.activations, [{ kind: 'bonus' }]);
  assert.deepEqual(
    changedFields(values, draftValues(values, opened, type)),
    []
  );

  const renamed = { ...opened, name: 'Outro' };
  assert.deepEqual(
    changedFields(values, draftValues(values, renamed, type)).map(
      (c) => c.field
    ),
    ['name']
  );

  // Adding a part states the whole classification of an old ability.
  const added = {
    ...opened,
    activations: [...opened.activations, { kind: 'passive' as const }],
    mode: 'and' as const,
  };
  assert.deepEqual(
    Object.fromEntries(
      changedFields(values, draftValues(values, added, type)).map((c) => [
        c.field,
        c.value,
      ])
    ),
    {
      activations: '[{"kind":"bonus"},{"kind":"passive"}]',
      activationMode: 'and',
    }
  );

  const cleared = { ...opened, activations: [] };
  assert.deepEqual(changedFields(values, draftValues(values, cleared, type)), [
    { field: 'activations', value: '[]' },
  ]);
});

test('the preview never says "undefined"', () => {
  const usage = draftUsage(
    {
      ...toDraft({}),
      variesBy: '',
      limits: [
        { max: 1, per: 'custom', variations: [{ max: 2, powerId: 'gone' }] },
      ],
      costs: [{ text: '' }],
    },
    () => undefined
  );
  const said = [labelOf(usage).text, ...(usage.limits ?? []).map(limitText)];
  assert.ok(!said.join(' ').includes('undefined'), said.join(' '));
  assert.equal(usage.cost, undefined);
});

console.log(`\n${passed} passed`);
