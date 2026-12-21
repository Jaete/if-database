/**
 * Lógica pura do catálogo de itens (sem banco): visões por papel, filtros,
 * validação do que a staff grava, texto dos efeitos e colunas que perdem dado.
 *
 * Rodado via: npm run test:items
 */
import assert from 'node:assert/strict';
import {
  EMPTY_FILTERS,
  ItemInputError,
  activeFilterChips,
  cleanCategoryInput,
  cleanEffect,
  cleanEffectInput,
  cleanItemInput,
  cleanNewCategoryInput,
  columnKey,
  displayOf,
  droppedColumns,
  extraColumnsOf,
  fixedColumnsOf,
  glossaryFor,
  matchesFilters,
  shopIdOf,
  shopOf,
  SHOPS,
  BUILTIN_SHOP_IDS,
  BUILTIN_SHOP_VIEWS,
  EVENTS_SHOP,
  assignableShops,
  splitProperty,
  statOf,
  toCategoryView,
  toEffectView,
  toItemView,
  type ICategoryView,
  type IItemView,
} from '../lib/itemCatalog';
import { describeValue, effectText, prettyFormula } from '../lib/itemFormat';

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
const rejects = (fn: () => unknown, pattern: RegExp) =>
  assert.throws(
    fn,
    (e) => e instanceof ItemInputError && pattern.test(e.message)
  );

const doc = {
  _id: 'a1',
  name: 'Killer Bow',
  slug: 'killer-bow',
  kind: 'weapon',
  categoryId: 'c1',
  categoryKey: 't17:arcos',
  categoryName: 'Arcos',
  shop: 't17',
  tier: 'S',
  price: 6600,
  availability: 44,
  weapon: {
    damage: {
      count: 1,
      die: 12,
      abilities: ['dex'],
      bonus: 6,
      raw: 'd12 + dex + 6',
    },
    range: '45m a 182m',
    extraRange: '+6m',
    shots: null,
    reload: null,
  },
  effects: [
    {
      type: 'ref',
      effectId: 'efeitosRanged.perseguidora',
      scope: 'efeitosRanged',
      forumKey: 'efeitosRanged.perseguidora',
      name: 'Perseguidora',
    },
  ],
  extra: { alcanceExtra: '+6m' },
  source: {
    source: 'forum',
    topic: 't17',
    post: 1,
    key: 't17:arcos:killer-bow',
  },
  curatedFields: ['price'],
  warnings: [{ type: 'price-anomaly', message: 'x' }],
  flags: ['f'],
};

test('a leitura pública não leva curadoria, avisos nem origem', () => {
  const visitor = toItemView(doc, false);
  assert.equal(visitor.curatedFields, undefined);
  assert.equal(visitor.warnings, undefined);
  assert.equal(visitor.flags, undefined);
  assert.equal(visitor.sourceTopic, undefined);
  assert.equal(visitor.isApp, undefined);
  assert.equal(JSON.stringify(visitor).includes('isApp'), false);
  assert.equal(JSON.stringify(visitor).includes('curatedFields'), false);
  const staff = toItemView(doc, true);
  assert.deepEqual(staff.curatedFields, ['price']);
  assert.equal(staff.warnings?.length, 1);
  assert.equal(staff.sourceTopic, 't17');
  assert.equal(staff.isApp, false);
  const category = toCategoryView(
    {
      _id: 'c1',
      key: 't17:arcos',
      name: 'Arcos',
      curatedFields: ['name'],
      source: { source: 'forum' },
    },
    false
  );
  assert.equal(category.curatedFields, undefined);
  assert.equal(category.isApp, undefined);
  assert.equal(toCategoryView({ source: { source: 'app' } }, true).isApp, true);
  const effect = toEffectView(
    {
      key: 'efeitosRanged.perseguidora',
      curatedFields: ['name'],
      source: { source: 'forum' },
    },
    [],
    false
  );
  assert.equal(effect.curatedFields, undefined);
  assert.equal(effect.isApp, undefined);
  assert.equal(JSON.stringify(effect).includes('isApp'), false);
  assert.equal(
    toEffectView({ source: { source: 'app' } }, [], true).isApp,
    true
  );
});

test('exibição por tipo e número principal', () => {
  assert.equal(displayOf('weapon'), 'table');
  assert.equal(displayOf('shield'), 'table');
  assert.equal(displayOf('consumable'), 'cards');
  assert.equal(displayOf('service'), 'cards');
  assert.equal(displayOf('grimoire'), 'books');
  assert.deepEqual(statOf(toItemView(doc, false)), {
    label: 'Dano',
    value: 'd12 + DES + 6',
  });
  assert.equal(prettyFormula('d8 + * + 1'), 'd8 + * + 1');
});

test('texto dos efeitos tipados', () => {
  assert.equal(
    effectText({ type: 'damage', dice: '1d6', element: 'fogo', when: 'crit' }),
    '+1d6 de dano de fogo · em acerto crítico'
  );
  assert.equal(
    effectText({
      type: 'condition',
      condition: 'sleep',
      mode: 'apply',
      save: 'wis',
      saveDc: 12,
    }),
    'Aplica Sono · teste de SAB CD 12'
  );
  assert.equal(
    effectText({ type: 'condition', condition: 'poison', mode: 'cure' }),
    'Remove Veneno'
  );
  assert.equal(
    effectText({ type: 'heal', amount: '2d5', resource: 'hp' }),
    'Restaura 2d5 HP'
  );
  assert.equal(
    effectText({
      type: 'modifier',
      target: 'damage',
      value: -25,
      unit: 'percent',
    }),
    'Dano −25%'
  );
  assert.equal(
    effectText({ type: 'element', element: 'gelo', mode: 'attack' }),
    'Gelo no ataque'
  );
  assert.equal(describeValue('price', 6600), '6.600');
  assert.equal(describeValue('offShop', true), 'fora da loja');
  assert.equal(describeValue('tier', null), '—');
});

test('filtros: loja, categoria, tier, preço, efeito e busca', () => {
  const categories = new Map<string, ICategoryView>([
    [
      'c1',
      toCategoryView(
        {
          _id: 'c1',
          key: 't17:arcos',
          name: 'Arcos',
          topic: 't17',
          source: { source: 'forum' },
        },
        false
      ),
    ],
  ]);
  const item = toItemView(doc, false);
  const f = (patch: Partial<typeof EMPTY_FILTERS>) =>
    matchesFilters(item, { ...EMPTY_FILTERS, ...patch }, categories);
  assert.ok(f({}));
  assert.ok(f({ shop: 't17' }));
  assert.ok(!f({ shop: 't18' }));
  assert.ok(f({ tiers: ['S', 'A'] }));
  assert.ok(!f({ tiers: ['F'] }));
  assert.ok(f({ priceMin: 6000, priceMax: 7000 }));
  assert.ok(!f({ priceMax: 500 }));
  assert.ok(f({ hasEffect: true }));
  assert.ok(f({ query: 'perseguidora' }));
  assert.ok(f({ query: 'DES' }));
  assert.ok(!f({ query: 'excalibur' }));
  // Dano base não conta como efeito.
  const plain = { ...item, effects: [] } as IItemView;
  assert.ok(
    !matchesFilters(plain, { ...EMPTY_FILTERS, hasEffect: true }, categories)
  );
  // Texto livre (custom) não conta como efeito.
  const custom = {
    ...item,
    effects: [{ type: 'custom', text: 'Brilha no escuro' }],
  } as IItemView;
  assert.ok(
    !matchesFilters(custom, { ...EMPTY_FILTERS, hasEffect: true }, categories)
  );
  const typed = {
    ...custom,
    effects: [
      ...custom.effects,
      { type: 'heal', amount: '1d4', resource: 'hp' },
    ],
  } as IItemView;
  assert.ok(
    matchesFilters(typed, { ...EMPTY_FILTERS, hasEffect: true }, categories)
  );
  // Item sem tier some quando há filtro de tier; sem preço some com teto.
  const none = { ...item, tier: null, price: null } as IItemView;
  assert.ok(
    !matchesFilters(none, { ...EMPTY_FILTERS, tiers: ['S'] }, categories)
  );
  assert.ok(
    !matchesFilters(none, { ...EMPTY_FILTERS, priceMax: 100 }, categories)
  );
  const chips = activeFilterChips(
    { ...EMPTY_FILTERS, tiers: ['S', 'B'], hasEffect: true, query: 'arco' },
    categories
  );
  assert.deepEqual(
    chips.map((c) => c.label),
    ['Tier B, S', 'Tem efeito', '“arco”']
  );
});

test('item: validação dos campos', () => {
  const ok = cleanItemInput(
    {
      name: ' Arco ',
      categoryId: 'c1',
      kind: 'weapon',
      price: '150',
      availability: 93,
      tier: 'F',
    },
    { partial: false }
  );
  assert.equal(ok.name, 'Arco');
  assert.equal(ok.price, 150);
  rejects(
    () =>
      cleanItemInput({ categoryId: 'c1', kind: 'weapon' }, { partial: false }),
    /nome/
  );
  rejects(
    () => cleanItemInput({ name: 'A', kind: 'weapon' }, { partial: false }),
    /categoria/
  );
  rejects(() => cleanItemInput({ price: -1 }, { partial: true }), /Custo/);
  rejects(
    () => cleanItemInput({ availability: 101 }, { partial: true }),
    /0 a 100/
  );
  rejects(() => cleanItemInput({ tier: 'Z' }, { partial: true }), /Tier/);
  rejects(() => cleanItemInput({ kind: 'dragon' }, { partial: true }), /Tipo/);
  rejects(
    () => cleanItemInput({ slots: ['head', 'tail'] }, { partial: true }),
    /Slots/
  );
  // PUT parcial só leva o que veio; campo desconhecido é ignorado.
  assert.deepEqual(
    cleanItemInput(
      { price: 5, source: { source: 'app' }, curatedFields: [] },
      { partial: true }
    ),
    { price: 5 }
  );
  assert.equal(cleanItemInput({ price: '' }, { partial: true }).price, null);
  assert.equal(
    cleanItemInput({ packSize: 10 }, { partial: true }).packSize,
    10
  );
  rejects(() => cleanItemInput({ packSize: 0 }, { partial: true }), /Unidades/);
});

test('efeitos: cada tipo exige o que a ficha precisa', () => {
  rejects(() => cleanEffect({ type: 'damage', dice: 'muito' }), /dados/);
  assert.deepEqual(
    cleanEffect({ type: 'damage', dice: '1d6', element: 'fogo', when: 'crit' }),
    { type: 'damage', dice: '1d6', element: 'fogo', when: 'crit' }
  );
  rejects(
    () => cleanEffect({ type: 'condition', condition: 'sleep', save: 'wis' }),
    /CD é obrigatória/
  );
  assert.deepEqual(
    cleanEffect({
      type: 'condition',
      condition: 'sleep',
      save: 'wis',
      saveDc: '12',
      duration: '1 minuto',
    }),
    {
      type: 'condition',
      condition: 'sleep',
      mode: 'apply',
      save: 'wis',
      saveDc: 12,
      duration: '1 minuto',
    }
  );
  rejects(
    () => cleanEffect({ type: 'condition', condition: 'nada' }),
    /condição/
  );
  rejects(
    () => cleanEffect({ type: 'modifier', target: 'damage', value: '' }),
    /valor/
  );
  rejects(() => cleanEffect({ type: 'ref' }), /catálogo/);
  rejects(() => cleanEffect({ type: 'custom', text: '  ' }), /escreva/);
  rejects(() => cleanEffect({ type: 'xyz' }), /desconhecido/);
  rejects(() => cleanEffect(null), /formato/);
  assert.equal(
    cleanEffect({
      type: 'heal',
      amount: '1',
      resource: 'spellSlot',
      slotLevel: 3,
    }).type,
    'heal'
  );
});

test('efeito nomeado e categoria: validação', () => {
  assert.equal(
    cleanEffectInput(
      { name: 'X', scope: 'efeitosMelee', description: 'texto' },
      { partial: false }
    ).scope,
    'efeitosMelee'
  );
  rejects(
    () =>
      cleanEffectInput(
        { name: 'X', scope: 'nada', description: 't' },
        { partial: false }
      ),
    /escopo/
  );
  rejects(
    () =>
      cleanEffectInput(
        { name: 'X', scope: 'efeitosMelee' },
        { partial: false }
      ),
    /texto/
  );
  rejects(
    () =>
      cleanEffectInput(
        { mechanics: [{ type: 'ref', effectId: 'a.b' }] },
        { partial: true }
      ),
    /outro efeito/
  );
  assert.deepEqual(
    cleanCategoryInput({ name: ' A ', properties: [' Leve ', ''], source: 1 }),
    { name: 'A', properties: ['Leve'] }
  );
  rejects(() => cleanCategoryInput({ name: '' }), /nome/);
});

test('colunas extras: chave, listagem e o que se perde', () => {
  assert.equal(columnKey('Alcance extra'), 'alcanceExtra');
  assert.equal(columnKey('Tipo de descanso'), 'tipoDeDescanso');
  const cols = [
    'Tipo',
    'Tier',
    'Custo',
    'Dispon.',
    'Dano',
    'Habilidade',
    'Alcance extra',
  ];
  const extras = extraColumnsOf({ columns: cols });
  assert.deepEqual(extras, [{ key: 'alcanceExtra', label: 'Alcance extra' }]);
  const keys = new Set(['alcanceExtra']);
  assert.deepEqual(droppedColumns(cols, cols, keys), []);
  assert.deepEqual(droppedColumns(cols, cols.slice(0, -1), keys), [
    { key: 'alcanceExtra', label: 'Alcance extra', renamedTo: null },
  ]);
  const renamed = [...cols.slice(0, -1), 'Alcance+'];
  assert.deepEqual(droppedColumns(cols, renamed, keys), [
    { key: 'alcanceExtra', label: 'Alcance extra', renamedTo: 'Alcance+' },
  ]);
  // Coluna fixa removida não é "dado perdido".
  assert.deepEqual(
    droppedColumns(
      cols,
      cols.filter((c) => c !== 'Dano'),
      keys
    ),
    []
  );
  assert.deepEqual(fixedColumnsOf({ columns: cols }), [
    'Tipo',
    'Tier',
    'Custo',
    'Dispon.',
    'Dano',
    'Habilidade',
  ]);
  // Coluna nova, ainda sem dado, já é campo do item.
  assert.deepEqual(
    extraColumnsOf({ columns: [...cols, 'Nova coluna'] }).map((c) => c.key),
    ['alcanceExtra', 'novaColuna']
  );
});

test('glossário das propriedades', () => {
  assert.deepEqual(splitProperty('Distância: 45m a 182m'), {
    name: 'Distância',
    value: '45m a 182m',
  });
  assert.deepEqual(splitProperty('Arremesso 6m a 18m'), {
    name: 'Arremesso',
    value: '6m a 18m',
  });
  assert.deepEqual(splitProperty('Versátil (2d6)'), {
    name: 'Versátil',
    value: '2d6',
  });
  assert.ok(glossaryFor('Pesado'));
  assert.ok(glossaryFor('Recarrega: Após 5 disparos'));
  assert.ok(glossaryFor('Duas mãos'));
  assert.equal(glossaryFor('Mágico'), null);
});

test('shopOf e shopIdOf com lista de seções customizadas', () => {
  const custom = [
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  const allShops = [
    { id: 't17', name: 'Armas', label: 'Loja de Armas' },
    ...custom,
  ];
  assert.equal(shopOf('shop-alimentos', allShops).name, 'Alimentos');
  // Id fora da lista: seção neutra, nunca o rótulo de outra.
  assert.equal(shopOf('shop-alimentos').name, 'Sem seção');
  assert.equal(shopOf('shop-alimentos').id, 'shop-alimentos');
  const catCustom = { topic: 'csv', shop: 'shop-alimentos' };
  assert.equal(shopIdOf(catCustom, allShops), 'shop-alimentos');
  assert.equal(shopIdOf(catCustom), 'csv');
  const catBuiltin = { topic: 't17', shop: null };
  assert.equal(shopIdOf(catBuiltin, allShops), 't17');
  assert.equal(shopIdOf(catBuiltin), 't17');
});

test('seção app extinta: fora de SHOPS, reservada e sem quebrar', () => {
  assert.ok(!SHOPS.some((s) => s.id === 'app'));
  assert.ok(BUILTIN_SHOP_IDS.has('app'));
  assert.ok(!BUILTIN_SHOP_VIEWS.some((s) => s.id === 'app'));
  for (const id of ['app', 'zz-desconhecido', '']) {
    const shop = shopOf(id);
    assert.equal(shop.name, 'Sem seção');
    assert.notEqual(shop.name, 'Outros');
  }
  // Documento antigo (tópico app, sem shop) cai em Eventos.
  assert.equal(shopIdOf({ topic: 'app', shop: null }), EVENTS_SHOP.key);
  assert.equal(shopIdOf({ topic: 'app', shop: 'app' }), EVENTS_SHOP.key);
  // 'app' não é destino válido de categoria.
  rejects(() => cleanCategoryInput({ shop: 'app' }), /Loja desconhecida/);
  assert.deepEqual(
    assignableShops([...SHOPS, { id: 'app' }]).map((x) => x.id),
    SHOPS.map((x) => x.id)
  );
});

test('cleanCategoryInput aceita id de seção customizada', () => {
  const custom = [
    { id: 't17', name: 'Armas', label: 'Loja de Armas' },
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  const r = cleanCategoryInput({ shop: 'shop-alimentos' }, { shops: custom });
  assert.equal(r.shop, 'shop-alimentos');
  rejects(
    () => cleanCategoryInput({ shop: 'shop-alimentos' }),
    /Loja desconhecida/
  );
  rejects(
    () => cleanCategoryInput({ shop: 'shop-inexistente' }, { shops: custom }),
    /Loja desconhecida/
  );
});

test('cleanNewCategoryInput aceita id de seção customizada', () => {
  const custom = [
    { id: 't17', name: 'Armas', label: 'Loja de Armas' },
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  const r = cleanNewCategoryInput(
    { name: 'Vegetais', shop: 'shop-alimentos', kind: 'misc' },
    custom
  );
  assert.equal(r.shop, 'shop-alimentos');
  rejects(
    () =>
      cleanNewCategoryInput({
        name: 'Vegetais',
        shop: 'shop-alimentos',
        kind: 'misc',
      }),
    /Loja desconhecida/
  );
});

console.log(`\n${passed} passed`);
