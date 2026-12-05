/**
 * The JSON Schema form engine (lib/formSchema): which fields are visible
 * (dependencies, if/then/else, oneOf), what an edit cascades to, values kept per
 * variant, defaults and limits; plus the block schemas of the panel.
 * `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import {
  activeFields,
  clampNumber,
  discriminatorKey,
  listLimits,
  resolveRef,
  visibleFields,
  widgetFor,
} from '../lib/formSchema/eval';
import {
  applyPatches,
  createFormStash,
  planChange,
  revealMessage,
} from '../lib/formSchema/change';
import type { FormValue, IFormSchema } from '../lib/formSchema/types';
import {
  PORTAL_BLOCK_SCHEMAS,
  itemSchemaOf,
  itemsSchemaOf,
} from '../components/PortalEditor/schemas';
import { PORTAL_CONTENT } from '../lib/portalContent';
import { PORTAL_BLOCK_DEFS } from '../components/PortalEditor/sections';

let failed = 0;
function test(name: string, run: () => void) {
  try {
    run();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL - ${name}`);
    console.error(error);
  }
}

const keys = (schema: IFormSchema, data: FormValue, root?: IFormSchema) =>
  visibleFields(schema, data, root).map((field) => field.key);

// ── the "Ver todas" header (dependencies + a stored-as-text boolean) ─────

const heading = PORTAL_BLOCK_SCHEMAS.quests.properties!.heading;

test('dependencies: the button fields show while the text is filled', () => {
  const on = { title: 'A', icon: '⚔', action: 'Ver todas', indexTitle: 'B' };
  assert.deepEqual(keys(heading, on), [
    'title',
    'icon',
    'seeAll',
    'action',
    'indexTitle',
  ]);
  assert.deepEqual(keys(heading, { ...on, action: '' }), [
    'title',
    'icon',
    'seeAll',
  ]);
});

test('presenceOf: off empties the text, on brings it (or the default) back', () => {
  const data = { title: 'A', icon: '⚔', action: 'Calendário', indexTitle: 'B' };
  const off = planChange({
    schema: heading,
    data,
    stash: {},
    scope: 'b1',
    path: ['seeAll'],
    value: false,
  });
  const after = applyPatches(data, off.patches);
  assert.equal(after.action, '');
  // The window title is kept: the strict validator still requires it.
  assert.equal(after.indexTitle, 'B');
  assert.equal('seeAll' in after, false);
  assert.deepEqual(off.revealed, []);

  const on = planChange({
    schema: heading,
    data: after,
    stash: off.stash,
    scope: 'b1',
    path: ['seeAll'],
    value: true,
  });
  assert.equal(applyPatches(after, on.patches).action, 'Calendário');
  assert.deepEqual(on.revealed, ['Texto do botão', 'Título da janela']);

  // Nothing stashed (text was already empty): the default fills it.
  const fresh = planChange({
    schema: heading,
    data: { title: 'A', icon: '⚔', action: '', indexTitle: 'B' },
    stash: {},
    scope: 'b2',
    path: ['seeAll'],
    value: true,
  });
  assert.equal(
    applyPatches(
      { title: 'A', icon: '⚔', action: '', indexTitle: 'B' },
      fresh.patches
    ).action,
    'Ver todas'
  );
});

test('a plain edit is the only patch', () => {
  const data = { title: 'A', icon: '⚔', action: 'Ver', indexTitle: 'B' };
  const plan = planChange({
    schema: heading,
    data,
    stash: {},
    scope: 'b1',
    path: ['title'],
    value: 'Novo',
  });
  assert.deepEqual(plan.patches, [{ path: ['title'], value: 'Novo' }]);
  assert.deepEqual(plan.revealed, []);
});

// ── oneOf by a discriminator ────────────────────────────────────────

const source: IFormSchema = {
  type: 'object',
  required: ['mode'],
  properties: {
    mode: { title: 'Origem', type: 'string', enum: ['manual', 'auto'] },
    shortcuts: { title: 'Atalhos', type: 'boolean' },
  },
  oneOf: [
    {
      title: 'Manual',
      properties: {
        mode: { const: 'manual' },
        items: {
          title: 'Itens',
          type: 'array',
          minItems: 1,
          items: { type: 'string' },
        },
      },
    },
    {
      title: 'Automático',
      properties: {
        mode: { const: 'auto' },
        feed: {
          title: 'Fonte',
          type: 'string',
          const: 'recentes',
          readOnly: true,
        },
        count: {
          title: 'Quantidade',
          type: 'integer',
          minimum: 1,
          maximum: 20,
          default: 10,
        },
        items: { title: 'Itens', type: 'array', items: { type: 'string' } },
      },
    },
  ],
};

test('oneOf: the discriminator is the property every variant pins', () => {
  assert.equal(discriminatorKey(source, source.oneOf!), 'mode');
  assert.equal(
    discriminatorKey(source, [
      { properties: { a: { const: 1 } } },
      { properties: { b: {} } },
    ]),
    null
  );
});

test('oneOf: only the active variant shows, after the choice', () => {
  assert.deepEqual(keys(source, { mode: 'manual' }), [
    'mode',
    'items',
    'shortcuts',
  ]);
  assert.deepEqual(keys(source, { mode: 'auto' }), [
    'mode',
    'feed',
    'count',
    'items',
    'shortcuts',
  ]);
  assert.deepEqual(keys(source, { mode: 'zzz' }), ['mode', 'shortcuts']);
});

test('oneOf: the choice takes its options from the variants', () => {
  const bare: IFormSchema = {
    type: 'object',
    properties: { kind: { type: 'string' } },
    oneOf: [
      { title: 'Link', properties: { kind: { const: 'link' } } },
      { title: 'Diálogo', properties: { kind: { const: 'dialog' } } },
      { title: 'Bloco', properties: { kind: { const: 'block' } } },
      { title: 'Nenhum', properties: { kind: { const: 'none' } } },
    ],
  };
  const [field] = visibleFields(bare, { kind: 'link' });
  assert.deepEqual(field.schema.enum, ['link', 'dialog', 'block', 'none']);
  assert.deepEqual(field.schema.enumNames, [
    'Link',
    'Diálogo',
    'Bloco',
    'Nenhum',
  ]);
  // 4 options: a select; the fixed const of a variant never turns into a readonly.
  assert.equal(widgetFor(field.schema, bare), 'select');
});

test('oneOf: a declared enum still gets its names from the variant titles', () => {
  const [mode] = visibleFields(source, { mode: 'manual' });
  assert.deepEqual(mode.schema.enum, ['manual', 'auto']);
  assert.deepEqual(mode.schema.enumNames, ['Manual', 'Automático']);
  assert.equal(widgetFor(mode.schema, source), 'segmented');
});

test('oneOf: values are kept per variant and come back', () => {
  let data: FormValue = { mode: 'manual', items: ['a', 'b'] };
  let stash = {};
  const go = (path: string[], value: unknown) => {
    const plan = planChange({
      schema: source,
      data,
      stash,
      scope: 'q',
      path,
      value,
    });
    data = applyPatches(data, plan.patches);
    stash = plan.stash;
    return plan;
  };
  const toAuto = go(['mode'], 'auto');
  assert.deepEqual(toAuto.revealed, ['Fonte', 'Quantidade']);
  // Same name and type in both variants: one value, it passes over.
  assert.deepEqual(data.items, ['a', 'b']);
  assert.equal(data.count, 10);
  assert.equal(data.feed, 'recentes');

  go(['count'], 15);
  go(['mode'], 'manual');
  // Only the active variant is stored.
  assert.equal('count' in data, false);
  assert.equal('feed' in data, false);
  assert.deepEqual(data.items, ['a', 'b']);

  go(['mode'], 'auto');
  assert.equal(data.count, 15);
});

test('oneOf: a field with the same name but another type does not pass over', () => {
  const schema: IFormSchema = {
    type: 'object',
    properties: { k: { type: 'string', enum: ['a', 'b'] } },
    oneOf: [
      {
        properties: { k: { const: 'a' }, v: { type: 'string', default: 'x' } },
      },
      { properties: { k: { const: 'b' }, v: { type: 'integer', default: 3 } } },
    ],
  };
  let data: FormValue = { k: 'a', v: 'text' };
  let stash = {};
  const go = (path: string[], value: unknown) => {
    const plan = planChange({ schema, data, stash, scope: 's', path, value });
    data = applyPatches(data, plan.patches);
    stash = plan.stash;
  };
  go(['k'], 'b');
  assert.equal(data.v, 3);
  go(['v'], 9);
  go(['k'], 'a');
  assert.equal(data.v, 'text');
  go(['k'], 'b');
  assert.equal(data.v, 9);
});

// ── if / then / else and dependencies ──────────────────────────────

const conditional: IFormSchema = {
  type: 'object',
  properties: {
    kind: { type: 'string', enum: ['link', 'none'] },
    label: { type: 'string', title: 'Texto' },
  },
  if: { properties: { kind: { const: 'link' } } },
  then: {
    required: ['href'],
    properties: { href: { type: 'string', title: 'Link' } },
  },
  else: { properties: { note: { type: 'string', title: 'Nota' } } },
};

test('if/then/else: the matching branch shows after the tested control', () => {
  assert.deepEqual(keys(conditional, { kind: 'link' }), [
    'kind',
    'href',
    'label',
  ]);
  assert.deepEqual(keys(conditional, { kind: 'none' }), [
    'kind',
    'note',
    'label',
  ]);
  const fields = visibleFields(conditional, { kind: 'link' });
  assert.equal(fields.find((f) => f.key === 'href')?.required, true);
  assert.equal(fields.find((f) => f.key === 'href')?.trigger, 'kind');
});

test('if: minimum, maximum and enum conditions', () => {
  const schema: IFormSchema = {
    type: 'object',
    properties: { n: { type: 'integer' } },
    if: { properties: { n: { minimum: 5, maximum: 9 } } },
    then: { properties: { extra: { type: 'string' } } },
  };
  assert.deepEqual(keys(schema, { n: 7 }), ['n', 'extra']);
  assert.deepEqual(keys(schema, { n: 4 }), ['n']);
  assert.deepEqual(keys(schema, { n: 10 }), ['n']);
});

test('dependencies: the array form makes fields required; the schema form reveals', () => {
  const schema: IFormSchema = {
    type: 'object',
    properties: {
      a: { type: 'string' },
      b: { type: 'string' },
      c: { type: 'boolean' },
    },
    dependencies: {
      a: ['b'],
      c: { properties: { d: { type: 'string', title: 'D' } } },
    },
  };
  const none = visibleFields(schema, {});
  assert.equal(none.find((f) => f.key === 'b')?.required, false);
  const withA = visibleFields(schema, { a: 'x' });
  assert.equal(withA.find((f) => f.key === 'b')?.required, true);
  assert.deepEqual(keys(schema, { c: true }), ['a', 'b', 'c', 'd']);
  assert.deepEqual(keys(schema, {}), ['a', 'b', 'c']);
});

test('hiding a field stores its value; showing it again restores it', () => {
  let data: FormValue = { kind: 'none', note: 'minha nota', label: 'L' };
  let stash = {};
  const go = (value: string) => {
    const plan = planChange({
      schema: conditional,
      data,
      stash,
      scope: 'c',
      path: ['kind'],
      value,
    });
    data = applyPatches(data, plan.patches);
    stash = plan.stash;
  };
  go('link');
  assert.equal('note' in data, false);
  assert.equal(data.label, 'L');
  go('none');
  assert.equal(data.note, 'minha nota');
});

test('revealMessage and the session stash', () => {
  assert.equal(revealMessage([]), '');
  assert.equal(revealMessage(['Fonte']), 'Apareceu 1 campo: Fonte.');
  assert.equal(
    revealMessage(['Texto do botão', 'Título da janela']),
    'Apareceram 2 campos: Texto do botão e Título da janela.'
  );
  assert.equal(
    revealMessage(['A', 'B', 'C']),
    'Apareceram 3 campos: A, B e C.'
  );
  const stash = createFormStash();
  stash.set({ k: 1 });
  assert.deepEqual(stash.get(), { k: 1 });
});

// ── resolution, widgets and limits ──────────────────────────────────

test('$ref resolves against the root $defs; siblings win', () => {
  const root: IFormSchema = {
    $defs: { name: { type: 'string', title: 'Nome', maxLength: 5 } },
  };
  const resolved = resolveRef(root, { $ref: '#/$defs/name', title: 'Outro' });
  assert.equal(resolved.title, 'Outro');
  assert.equal(resolved.maxLength, 5);
  assert.throws(() => resolveRef(root, { $ref: '#/$defs/zzz' }));
});

test('widgetFor: by type, enum size, readOnly and ui:widget', () => {
  const root: IFormSchema = {};
  assert.equal(widgetFor({ type: 'string' }, root), 'text');
  assert.equal(
    widgetFor({ type: 'string', 'ui:widget': 'textarea' }, root),
    'textarea'
  );
  assert.equal(widgetFor({ type: 'boolean' }, root), 'switch');
  assert.equal(
    widgetFor({ type: 'string', enum: ['a', 'b', 'c'] }, root),
    'segmented'
  );
  assert.equal(
    widgetFor({ type: 'string', enum: ['a', 'b', 'c', 'd'] }, root),
    'select'
  );
  assert.equal(
    widgetFor({ type: 'integer', minimum: 1, maximum: 20 }, root),
    'stepper'
  );
  assert.equal(widgetFor({ type: 'integer' }, root), 'number');
  assert.equal(
    widgetFor({ type: 'string', const: 'x', readOnly: true }, root),
    'readonly'
  );
  assert.equal(
    widgetFor({ type: 'array', items: { type: 'string' } }, root),
    'lines'
  );
  assert.equal(
    widgetFor({ type: 'array', items: { type: 'object' } }, root),
    'object-list'
  );
  assert.equal(widgetFor({ type: 'object' }, root), 'object');
});

test('limits: clampNumber and listLimits', () => {
  const quantity: IFormSchema = { type: 'integer', minimum: 1, maximum: 20 };
  assert.equal(clampNumber(quantity, 0), 1);
  assert.equal(clampNumber(quantity, 99), 20);
  assert.equal(clampNumber(quantity, 7.6), 8);
  assert.deepEqual(listLimits({ minItems: 1, maxItems: 20 }), {
    min: 1,
    max: 20,
  });
  assert.deepEqual(listLimits({}), { min: 0, max: Number.POSITIVE_INFINITY });
});

// ── the block schemas cover exactly what the blocks hold ─────────────

/** Leaf paths of a value; arrays of objects collapse to `[]` (their items). */
function leaves(value: unknown, prefix = ''): string[] {
  if (Array.isArray(value)) {
    return value.length > 0 && typeof value[0] === 'object'
      ? leaves(value[0], `${prefix}[]`)
      : [prefix];
  }
  if (typeof value === 'object' && value !== null) {
    return Object.entries(value).flatMap(([key, v]) =>
      leaves(v, prefix ? `${prefix}.${key}` : key)
    );
  }
  return [prefix];
}

/** Leaf paths a schema can edit (every conditional branch included). */
function schemaLeaves(
  root: IFormSchema,
  schema: IFormSchema,
  prefix = ''
): string[] {
  const shape = resolveRef(root, schema);
  const branches = [
    shape,
    ...Object.values(shape.dependencies ?? {}).flatMap((rule) =>
      Array.isArray(rule)
        ? []
        : ((rule as IFormSchema).oneOf ?? [rule as IFormSchema])
    ),
    // Branches of if/then/else and of a oneOf at the block level.
    ...(shape.then ? [shape.then] : []),
    ...(shape.else ? [shape.else] : []),
    ...(shape.oneOf ?? []),
  ];
  const out = new Set<string>();
  for (const branch of branches) {
    for (const [key, raw] of Object.entries(branch.properties ?? {})) {
      const property = resolveRef(root, raw);
      if (property['ui:options']?.presenceOf) continue;
      if ('const' in property && !property.type) continue;
      const path = prefix ? `${prefix}.${key}` : key;
      if (property.type === 'object') {
        schemaLeaves(root, property, path).forEach((p) => out.add(p));
      } else if (property.type === 'array' && property.items) {
        const item = resolveRef(root, property.items);
        if (item.type === 'object') {
          schemaLeaves(root, item, `${path}[]`).forEach((p) => out.add(p));
        } else out.add(path);
      } else out.add(path);
    }
  }
  return [...out];
}

test('every block schema covers the fields of the default blocks', () => {
  const seen = new Set<string>();
  for (const row of PORTAL_CONTENT.rows) {
    for (const block of row.blocks) {
      if (!block || seen.has(block.type)) continue;
      seen.add(block.type);
      const schema = PORTAL_BLOCK_SCHEMAS[block.type];
      const stored = leaves(block)
        .filter((path) => !/^(id|type|source\.|items\[\]\.id$)/.test(path))
        .sort();
      // `source` is covered by its own test (the origin of the items).
      const editable = schemaLeaves(schema, schema)
        .filter((path) => !path.startsWith('source.'))
        .sort();
      // `focusY`, the character `tone` and the quests `shortcuts` are optional: absent from the data.
      const optional = new Set(['items[].focusY', 'items[].tone', 'shortcuts']);
      assert.deepEqual(
        editable.filter((path) => !optional.has(path)),
        stored.filter((path) => !optional.has(path)),
        `fields of ${block.type}`
      );
    }
  }
  assert.equal(seen.size, 8);
});

test('block schemas: item schema, required fields and the "ver todas" header', () => {
  for (const type of Object.keys(
    PORTAL_BLOCK_SCHEMAS
  ) as (keyof typeof PORTAL_BLOCK_SCHEMAS)[]) {
    const schema = PORTAL_BLOCK_SCHEMAS[type];
    const item = itemSchemaOf(type);
    assert.equal(item === null, type === 'map' || type === 'online', type);
    if (item) {
      const list = itemsSchemaOf(type)!;
      // The ads of the spotlight may be none (0..10); the other lists 1..20.
      assert.deepEqual(
        listLimits(list),
        type === 'spotlight' ? { min: 0, max: 10 } : { min: 1, max: 20 },
        type
      );
      assert.equal(widgetFor(list, schema), 'object-list', type);
      assert.ok(activeFields(schema, item, {}).length > 0, type);
    }
  }
  assert.equal(itemSchemaOf('quests')?.properties?.image.type, 'string');
});

test('spotlight schema covers the fields of a blank block', () => {
  const blank = PORTAL_BLOCK_DEFS.spotlight.blank();
  const schema = PORTAL_BLOCK_SCHEMAS.spotlight;
  const stored = leaves(blank).sort();
  const editable = schemaLeaves(schema, schema).sort();
  // Optional: absent from the blank block (the slides list is empty).
  const optional = new Set(['plot.image', 'items[].image', 'items[].alt']);
  assert.deepEqual(
    editable.filter((path) => !optional.has(path) && !path.startsWith('items')),
    stored.filter((path) => !optional.has(path) && !path.startsWith('items'))
  );
  const item = itemSchemaOf('spotlight')!;
  assert.deepEqual(Object.keys(item.properties ?? {}).sort(), [
    'alt',
    'href',
    'image',
  ]);
  assert.equal(item.properties?.image['ui:widget'], 'image');
  assert.equal(item.properties?.href['ui:options']?.nullable, true);
});

test('spotlight schema: a hidden part keeps its fields (whenHidden keep)', () => {
  const schema = PORTAL_BLOCK_SCHEMAS.spotlight;
  for (const part of ['plot', 'recent', 'ads'] as const) {
    const group = schema.properties![part];
    const on = (group.dependencies!.show as { oneOf: IFormSchema[] }).oneOf[0];
    for (const [key, field] of Object.entries(on.properties!)) {
      if (key === 'show') continue;
      assert.equal(field['ui:options']?.whenHidden, 'keep', `${part}.${key}`);
    }
  }
});

test('online schema covers the stored fields; the limit is 1..50, default 20', () => {
  const blank = PORTAL_BLOCK_DEFS.online.blank();
  const schema = PORTAL_BLOCK_SCHEMAS.online;
  // The icon and the "Ver todas" parts of the heading are stored, never edited.
  const hidden = new Set([
    'heading.icon',
    'heading.action',
    'heading.indexTitle',
  ]);
  assert.deepEqual(
    schemaLeaves(schema, schema).sort(),
    leaves(blank)
      .filter((path) => !hidden.has(path))
      .sort()
  );
  const limit = schema.properties!.limit;
  assert.equal(limit.minimum, 1);
  assert.equal(limit.maximum, 50);
  assert.equal(limit.default, 20);
  assert.equal(widgetFor(limit, schema), 'online-limit');
  // Four switches, each with its hint, in the order of the block.
  const show = schema.properties!.show;
  assert.deepEqual(Object.keys(show.properties!), [
    'now',
    'last24h',
    'record',
    'totals',
  ]);
  for (const part of Object.values(show.properties!)) {
    assert.equal(widgetFor(part, schema), 'switch');
    assert.ok(part.description && part.description.length > 0);
  }
  // No conditional (hidden) fields: everything is on screen.
  assert.equal(schema.dependencies, undefined);
  assert.equal(
    activeFields(schema, schema, blank as unknown as FormValue).length,
    3
  );
});

if (failed > 0) {
  console.error(`${failed} test(s) failed`);
  process.exit(1);
}
console.log('formSchema: all ok');
