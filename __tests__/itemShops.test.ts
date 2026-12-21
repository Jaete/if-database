/**
 * Lógica pura das seções de loja: geração de slug, colisão com seções fixas,
 * função shopOf/shopIdOf com lista customizada e validação de categoria.
 * Também cobre a gravação de item.shop via buildCsvPlan com seção custom.
 *
 * Rodado via: npm run test:items  (integrado ao script existente) ou
 *             npx tsx __tests__/itemShops.test.ts
 */
import assert from 'node:assert/strict';
import {
  BUILTIN_SHOP_IDS,
  BUILTIN_SHOP_VIEWS,
  SHOPS,
  shopOf,
  shopIdOf,
  cleanCategoryInput,
  cleanNewCategoryInput,
  type IShop,
} from '../lib/itemCatalog';
import {
  buildCsvPlan,
  type ICsvSnapshot,
} from '../services/itemCsvImport.service';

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

test('BUILTIN_SHOP_VIEWS contém as mesmas seções que SHOPS com custom=false', () => {
  assert.equal(BUILTIN_SHOP_VIEWS.length, SHOPS.length);
  for (const view of BUILTIN_SHOP_VIEWS) {
    assert.equal(view.custom, false);
    const shop = SHOPS.find((s) => s.id === view.id);
    assert.ok(shop, `${view.id} deve estar em SHOPS`);
    assert.equal(view.name, shop.name);
    assert.equal(view.label, shop.label);
  }
});

test('BUILTIN_SHOP_IDS cobre todos os ids das seções fixas', () => {
  for (const shop of SHOPS) {
    assert.ok(
      BUILTIN_SHOP_IDS.has(shop.id),
      `${shop.id} deve estar em BUILTIN_SHOP_IDS`
    );
  }
  // Mais a chave reservada da seção 'app' extinta.
  assert.ok(BUILTIN_SHOP_IDS.has('app'));
  assert.equal(BUILTIN_SHOP_IDS.size, SHOPS.length + 1);
});

test('shopOf fallback: id desconhecido vira "Sem seção", sem lançar', () => {
  for (const id of ['inexistente', 'app']) {
    assert.equal(shopOf(id).name, 'Sem seção');
    assert.equal(shopOf(id, SHOPS).id, id);
  }
});

test('shopOf com lista customizada: resolve seção custom', () => {
  const extended: IShop[] = [
    ...SHOPS,
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  const found = shopOf('shop-alimentos', extended);
  assert.equal(found.id, 'shop-alimentos');
  assert.equal(found.name, 'Alimentos');
  assert.equal(shopOf('shop-alimentos').name, 'Sem seção');
});

test('shopIdOf: prefere category.shop quando na lista', () => {
  const extended: IShop[] = [
    ...SHOPS,
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  const cat = { topic: 'csv', shop: 'shop-alimentos' };
  assert.equal(shopIdOf(cat, extended), 'shop-alimentos');
  assert.equal(shopIdOf(cat), 'csv');
  assert.equal(shopIdOf({ topic: 't17', shop: null }), 't17');
  assert.equal(shopIdOf({ topic: 't17', shop: undefined }), 't17');
});

test('shopIdOf: shop fixo funciona sem lista explícita', () => {
  assert.equal(shopIdOf({ topic: 'csv', shop: 't17' }), 't17');
  // 'app' foi extinta: o shop dela não vale mais, cai no tópico.
  assert.equal(shopIdOf({ topic: 'csv', shop: 'app' }), 'csv');
});

test('cleanCategoryInput: aceita id de seção customizada', () => {
  const extended: IShop[] = [
    ...SHOPS,
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  const result = cleanCategoryInput(
    { shop: 'shop-alimentos' },
    { shops: extended }
  );
  assert.equal(result.shop, 'shop-alimentos');
});

test('cleanCategoryInput: rejeita id desconhecido mesmo com lista', () => {
  const extended: IShop[] = [
    ...SHOPS,
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  assert.throws(
    () => cleanCategoryInput({ shop: 'shop-inexistente' }, { shops: extended }),
    /Loja desconhecida/
  );
  assert.throws(
    () => cleanCategoryInput({ shop: 'shop-alimentos' }),
    /Loja desconhecida/
  );
});

test('cleanNewCategoryInput: aceita id de seção customizada', () => {
  const extended: IShop[] = [
    ...SHOPS,
    { id: 'shop-alimentos', name: 'Alimentos', label: 'Loja de Alimentos' },
  ];
  const result = cleanNewCategoryInput(
    { name: 'Vegetais', shop: 'shop-alimentos', kind: 'misc' },
    extended
  );
  assert.equal(result.shop, 'shop-alimentos');
  assert.equal(result.name, 'Vegetais');
});

test('cleanNewCategoryInput: rejeita seção custom sem lista', () => {
  assert.throws(
    () =>
      cleanNewCategoryInput({
        name: 'Vegetais',
        shop: 'shop-alimentos',
        kind: 'misc',
      }),
    /Loja desconhecida/
  );
});

test('cleanNewCategoryInput: seções fixas ainda funcionam sem lista', () => {
  const result = cleanNewCategoryInput({
    name: 'Teste',
    shop: 't17',
    kind: 'weapon',
  });
  assert.equal(result.shop, 't17');
});

// ── buildCsvPlan: item.shop com seção customizada ──────────────────────────

const CUSTOM_SHOP_VIEW = {
  id: 'shop-magica',
  name: 'Magia',
  label: 'Loja de Magia',
  custom: true as const,
};

const makeSnapshot = (shopOverride?: string): ICsvSnapshot => ({
  categories: [
    {
      _id: 'cat-id-1',
      key: 'app:pocoes',
      name: 'Poções',
      slug: 'pocoes',
      topic: 'csv',
      shop: shopOverride ?? null,
      kind: 'misc',
      description: '',
      banner: null,
      offShop: false,
      columnDefs: [],
      hasStoredColumnDefs: true,
      curatedFields: [],
    } as unknown as Parameters<typeof buildCsvPlan>[1]['categories'][0],
  ],
  items: [],
  shops: [...BUILTIN_SHOP_VIEWS, CUSTOM_SHOP_VIEW],
});

const SINGLE_CSV = `Categoria,Nome\nPoções,Elixir`;

test('buildCsvPlan: item.shop resolve seção customizada via snapshot.shops', () => {
  const snapshot = makeSnapshot('shop-magica');
  const plan = buildCsvPlan(
    { csv: SINGLE_CSV, mode: 'many', existing: 'update' },
    snapshot
  );
  assert.equal(plan.report.categories.length, 1);
  const cat = plan.report.categories[0];
  assert.equal(
    cat.shop,
    'shop-magica',
    'shop do relatório deve ser shop-magica'
  );
  assert.equal(cat.items.length, 1);
  const itemDoc = plan.itemOps[0];
  assert.ok(itemDoc, 'deve ter um itemOp');
  if ('insertOne' in itemDoc) {
    assert.equal(
      (itemDoc.insertOne.document as { shop: string }).shop,
      'shop-magica',
      'item.shop gravado deve ser shop-magica'
    );
  } else if ('updateOne' in itemDoc) {
    const set = (itemDoc.updateOne as { update: { $set?: { shop?: string } } })
      .update?.$set;
    if (set?.shop !== undefined) {
      assert.equal(
        set.shop,
        'shop-magica',
        'item.shop atualizado deve ser shop-magica'
      );
    }
  }
});

test('buildCsvPlan: sem snapshot.shops, seção custom cai no tópico', () => {
  const snapshot: ICsvSnapshot = {
    categories: makeSnapshot('shop-magica').categories,
    items: [],
  };
  const plan = buildCsvPlan(
    { csv: SINGLE_CSV, mode: 'many', existing: 'update' },
    snapshot
  );
  const cat = plan.report.categories[0];
  // shop-magica não está em BUILTIN_SHOP_VIEWS, então shopIdOf cai no topic 'csv'
  assert.equal(cat.shop, 'csv', 'sem shops no snapshot, cai no topic');
});

console.log(`\n${passed} passed`);
