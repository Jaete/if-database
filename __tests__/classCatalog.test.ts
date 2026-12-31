import assert from 'node:assert/strict';
import {
  buildCatalog,
  NO_FILTERS,
  tabOfItem,
  type ICatalogInput,
  type TCatalogView,
} from '../lib/classView/catalog';
import { repertoireOf } from '../lib/classView/screen';
import { spellListOf } from '../lib/classView/spells';
import type { IClassView, IClassViewPower } from '../lib/classView/types';

const power = (
  id: string,
  extra: Partial<IClassViewPower> = {}
): IClassViewPower => ({
  id,
  name: `Nome ${id}`,
  kind: 'ability',
  origin: 'base',
  description: '',
  tags: [],
  requirements: [],
  tables: [],
  improves: [],
  ...extra,
});

const spells = spellListOf(
  [
    {
      _id: 'a',
      name: 'Faísca',
      slug: 'faisca',
      circle: 0,
      mpCost: 0,
      schools: ['Evocação'],
      functions: ['Dano'],
    },
    {
      _id: 'b',
      name: 'Véu',
      slug: 'veu',
      circle: 3,
      mpCost: 5,
      school: 'Ilusão',
    },
  ],
  { circles: [{ fromLevel: 1, maxCircle: 3 }] as never }
)!;

const view = {
  edition: 2,
  archetypes: [
    {
      id: 'x',
      name: 'Xis',
      abilities: [power('ax', { level: 3 })],
      sharedRules: [power('sx')],
      techniques: [power('tx', { level: 7, tags: ['Fogo'] })],
    },
  ],
  abilities: [power('b2', { level: 2 }), power('b1', { level: 1 })],
  rules: [power('r')],
  techniques: [power('g3', { level: 3 }), power('g1', { level: 1 })],
  talents: [power('t')],
  lists: [
    spells,
    { id: 'rel', name: 'Relações', kind: 'relacao', items: [power('rel1')] },
    { id: 'old', name: 'Truques', kind: 'magias', items: [power('o')] },
  ],
} as unknown as IClassView;

const items = repertoireOf(view);
const catalog = (page: TCatalogView, extra: Partial<ICatalogInput> = {}) =>
  buildCatalog({
    view,
    items,
    page,
    query: '',
    filters: NO_FILTERS,
    group: 'all',
    level: 1,
    arc: '',
    ...extra,
  });
const keys = (c: ReturnType<typeof catalog>) =>
  c.sections.flatMap((s) => s.items.map((i) => i.key));
const all = items.map((i) => i.key).sort();

// Every item is on exactly one page, and the index lists all of them.
const pages = ['habilidades', 'tecnicas', 'magias'] as const;
assert.deepEqual(pages.flatMap((p) => keys(catalog(p))).sort(), all);
assert.deepEqual(keys(catalog('busca')).sort(), all);

// The groups of a page add up to it, and each item says which one it is in.
for (const page of pages) {
  const { tabs } = catalog(page);
  assert.deepEqual(
    tabs.flatMap((t) => keys(catalog(page, { group: t.id }))).sort(),
    keys(catalog(page)).sort()
  );
  for (const tab of tabs) {
    for (const item of catalog(page, { group: tab.id }).sections.flatMap(
      (s) => s.items
    )) {
      if (tab.id === 'meu') continue;
      assert.equal(tabOfItem(item, page, ''), tab.id, item.key);
    }
  }
}

assert.deepEqual(
  catalog('magias').tabs.map((t) => [t.label, t.note]),
  [
    ['Truques', 'aberto'],
    ['3º', 'aberto'],
    ['Truques', 'lista'],
  ]
);
assert.equal(spells.items[0].cost, '0 MP');
assert.deepEqual(spells.items[1].schools, ['Ilusão']);
const filtered = (page: TCatalogView, filters: Partial<typeof NO_FILTERS>) =>
  keys(catalog(page, { filters: { ...NO_FILTERS, ...filters } }));
assert.deepEqual(filtered('magias', { school: 'Evocação' }), ['l.magias.a']);
assert.deepEqual(filtered('magias', { func: 'Dano' }), ['l.magias.a']);
assert.deepEqual(filtered('busca', { tag: 'Fogo' }), ['x.x.tx']);
assert.deepEqual(filtered('tecnicas', { only: true }), ['gen.g1']);
// School and function are searched; spells never have a reading beside them.
assert.deepEqual(keys(catalog('busca', { query: 'ilusao' })), ['l.magias.b']);
assert.deepEqual(catalog('magias', { group: 'c:Truques' }).seq, []);

console.log('classCatalog ok');
