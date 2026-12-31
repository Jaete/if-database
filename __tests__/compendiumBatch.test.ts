import assert from 'node:assert/strict';
import { planImport } from '../lib/compendiumBatch';
import {
  compendiumFacts,
  compendiumFromPrompt,
  compendiumPromptFields,
  compendiumTemplate,
  parseCompendiumDoc,
} from '../lib/compendiumDoc';

const context = {
  slugOf: (name: string) => name.toLowerCase().replace(/\s+/g, '-'),
  classes: new Map([['mago', [{ id: 'abj', name: 'Abjurador' }]]]),
};
const existing = [{ _id: 'a1', slug: 'bola', name: 'Bola', circle: 3 }];
const plan = (entries: unknown) =>
  planImport('spells', entries, existing, context);

// Matched by _id, a rename keeps the slug and only the difference is written.
assert.deepEqual(plan([{ _id: 'a1', name: 'Esfera', circle: 3 }]).update, [
  { id: 'a1', slug: 'bola', set: { name: 'Esfera' } },
]);
assert.equal(plan(existing).unchanged, 1);

// New records default to draft.
assert.equal(plan([{ name: 'Luz', circle: 0 }]).create[0].status, 'draft');

for (const bad of [
  { name: 'Luz' },
  { name: 'Luz', circle: 0, elemento: 'fogo' },
  { name: 'Luz', circle: 0, status: 'oculto' },
  { name: 'Luz', circle: 0, access: [{ classSlug: 'bardo' }] },
  { _id: 'zz', name: 'Bola' },
]) {
  assert.equal(plan([bad]).errors.length, 1, JSON.stringify(bad));
}

const talent = (requirements: unknown) =>
  planImport('talents', [{ name: 'X', requirements }], [], context).errors;
assert.equal(
  talent({
    any: [
      { kind: 'talent', slug: 'y' },
      { kind: 'level', min: 3 },
    ],
  }).length,
  0
);
assert.equal(talent({ any: [] }).length, 1);

// Both templates read and plan without errors.
const known = new Map([
  ['mago', []],
  ['bruxo', []],
]);
for (const kind of ['spells', 'talents'] as const) {
  const doc = parseCompendiumDoc(kind, compendiumTemplate(kind));
  assert.deepEqual(doc.errors, []);
  const result = planImport(kind, doc.entries, [], {
    ...context,
    classes: known,
  });
  assert.deepEqual(result.errors, []);
  assert.equal(result.create.length, 1);

  // Showing a record in the form and saving it untouched changes nothing.
  const record = doc.entries[0];
  const values = Object.fromEntries(
    compendiumPromptFields(kind, record).map((f) => [f.name, f.initialValue])
  );
  assert.deepEqual(compendiumFromPrompt(kind, values, record), {});
  // And what the form writes reads back as the same value.
  const rewritten = compendiumFromPrompt(kind, values, {});
  for (const [key, value] of Object.entries(rewritten)) {
    if (key in record) assert.deepEqual(value, record[key], key);
  }
}

assert.deepEqual(
  parseCompendiumDoc('talents', compendiumTemplate('talents')).entries[0]
    .requirements,
  {
    all: [
      { kind: 'level', min: 3 },
      {
        any: [
          { kind: 'attribute', attribute: 'str', min: 13 },
          { kind: 'attribute', attribute: 'dex', min: 13 },
        ],
      },
      { kind: 'talent', slug: 'outro-talento' },
    ],
  }
);
assert.equal(
  parseCompendiumDoc('spells', '## X\n- Elemnto: fogo').errors.length,
  1
);

// Reading screens: only filled fields, no status.
assert.deepEqual(
  compendiumFacts('spells', {
    status: 'draft',
    mpCost: 3,
    activations: [{ kind: 'bonus' }],
    elements: [],
  }),
  [
    { label: 'Custo em PM', value: '3' },
    { label: 'Ativação', value: 'Bônus' },
  ]
);
assert.deepEqual(compendiumFacts('talents', {}), []);

console.log('compendiumBatch ok');

// Importing over an existing spell adds classes and never removes one.
{
  const classes = new Map([
    ['mago', [{ id: 'abj', name: 'Abjurador' }]],
    ['bardo', []],
  ]);
  const stored = {
    _id: 'b1',
    slug: 'luz',
    name: 'Luz',
    access: [{ classSlug: 'mago' }],
  };
  const merged = (access: unknown) =>
    planImport('spells', [{ name: 'Luz', access }], [stored], {
      ...context,
      classes,
    });

  assert.deepEqual(
    merged([{ classSlug: 'bardo' }, { classSlug: 'mago' }]).update[0].set
      .access,
    [{ classSlug: 'mago' }, { classSlug: 'bardo' }]
  );
  assert.deepEqual(
    merged([{ classSlug: 'mago', archetypeId: 'Abjurador' }]).update[0].set
      .access,
    [{ classSlug: 'mago' }, { classSlug: 'mago', archetypeId: 'abj' }]
  );
  assert.equal(merged([{ classSlug: 'mago' }]).unchanged, 1);
  assert.deepEqual(merged([{ classSlug: 'mago' }]).slugs, ['luz']);
}
