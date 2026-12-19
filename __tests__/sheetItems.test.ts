/**
 * Itens na ficha (regras puras): `npm run test:sheetitems`. Sem banco.
 */
import assert from 'node:assert/strict';
import {
  EquipmentError,
  addToInventory,
  buildSnapshot,
  backpackWithout,
  bonusOf,
  snapshotFromCatalog,
  collectItemIds,
  copyLabel,
  fitsSlot,
  groupOf,
  lineKey,
  matchBackpack,
  packOf,
  parseBackpackLine,
  planEquip,
  planEquipFromInventory,
  planMoveSlot,
  planStow,
  slotsFor,
  moveTargets,
  readInventory,
  readSlot,
  ruleLine,
  damageOf,
  sanitizeEquipment,
  setLineQty,
  withRefine,
  type IItemSnapshot,
  type ISlotCopy,
} from '../lib/sheetItems';
import { diffSheet } from '../lib/sheetDiff';
import type { ICatalog, IItemView } from '../lib/itemCatalog';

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

const id = (n: number) => String(n).padStart(24, '0');

const snap = (over: Partial<IItemSnapshot> = {}): IItemSnapshot => ({
  name: 'Item',
  slug: 'item',
  kind: 'gear',
  categoryKey: 'k',
  categoryName: 'K',
  tier: null,
  enhancementBonus: null,
  price: null,
  availability: null,
  description: null,
  icon: null,
  banner: null,
  slots: [],
  twoHanded: false,
  properties: [],
  weapon: null,
  armor: null,
  target: null,
  extra: {},
  packSize: null,
  effects: [],
  namedEffects: [],
  notes: [],
  contents: null,
  ...over,
});

const bow = snap({
  name: 'Killer Bow',
  kind: 'weapon',
  tier: 'S',
  slots: ['hand', 'offhand'],
  twoHanded: true,
  weapon: {
    damage: {
      count: 1,
      die: 12,
      abilities: ['dex'],
      bonus: 6,
      raw: 'd12 + dex + 6',
    },
    range: null,
    extraRange: null,
    shots: null,
    reload: null,
  },
});
const sword = snap({
  name: 'Long Sword',
  kind: 'weapon',
  tier: 'E',
  slots: ['hand', 'offhand'],
});
const dagger = snap({ name: 'Adaga', kind: 'weapon', slots: ['hand'] });
const spear = snap({
  name: 'Lança',
  kind: 'weapon',
  slots: ['hand', 'offhand'],
  properties: ['Versátil (2d6)'],
});
const buckler = snap({ name: 'Buckler', kind: 'shield', slots: ['offhand'] });
const potion = snap({ name: 'Potion', kind: 'consumable' });
const arrow = snap({ name: 'Fire Arrow', kind: 'ammo', packSize: 10 });
const meal = snap({ name: 'Refeição barata', kind: 'service' });
const ring = snap({
  name: 'Anel',
  slots: ['accessory1', 'accessory2'],
});

const catalog = new Map<string, IItemSnapshot>([
  [id(1), bow],
  [id(2), sword],
  [id(3), buckler],
  [id(4), potion],
  [id(5), arrow],
  [id(6), meal],
  [id(7), ring],
  [id(8), dagger],
  [id(9), spear],
]);

const copy = (
  itemId: string,
  snapshot: IItemSnapshot,
  refine = 0
): ISlotCopy => ({
  itemId,
  snapshot,
  refine,
});

const refuses = (fn: () => unknown, pattern: RegExp) =>
  assert.throws(fn, (error) => {
    assert.ok(error instanceof EquipmentError, String(error));
    assert.match((error as Error).message, pattern);
    return true;
  });

// ── Leitura ─────────────────────────────────────────────────

test('readSlot: cópia, texto antigo, objeto antigo e vazio', () => {
  assert.equal(readSlot(copy(id(1), bow, 2)).kind, 'copy');
  assert.deepEqual(readSlot('  Espada velha '), {
    kind: 'legacy',
    name: 'Espada velha',
  });
  assert.deepEqual(readSlot({ name: 'Anel', description: 'do avô' }), {
    kind: 'legacy',
    name: 'Anel',
    description: 'do avô',
  });
  assert.equal(readSlot('   ').kind, 'empty');
  assert.equal(readSlot(null).kind, 'empty');
  assert.equal(readSlot({}).kind, 'empty');
});

test('readSlot: refino fora de 0..9 é contido', () => {
  const read = readSlot({ ...copy(id(1), bow), refine: 99 });
  assert.equal(read.kind === 'copy' && read.copy.refine, 9);
});

test('readInventory ignora o que não é linha', () => {
  const lines = readInventory([
    { itemId: id(4), snapshot: potion, qty: 3 },
    'Potion x3',
    { itemId: id(5) },
  ]);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].qty, 3);
});

// ── Regras de espaço e duas mãos ────────────────────────────

test('fitsSlot: respeita os slots; duas mãos só na principal', () => {
  assert.equal(fitsSlot(sword, 'hand'), true);
  assert.equal(fitsSlot(sword, 'offhand'), true);
  assert.equal(fitsSlot(sword, 'head'), false);
  assert.equal(fitsSlot(bow, 'hand'), true);
  assert.equal(fitsSlot(bow, 'offhand'), false);
  assert.equal(fitsSlot(potion, 'hand'), false);
});

test('planEquip: arma de duas mãos esvazia a secundária e devolve o que sai', () => {
  const plan = planEquip(
    { hand: copy(id(2), sword), offhand: copy(id(3), buckler) },
    'hand',
    copy(id(1), bow, 2)
  );
  assert.equal(readSlot(plan.equipment.offhand).kind, 'empty');
  assert.equal(readSlot(plan.equipment.hand).kind, 'copy');
  assert.deepEqual(plan.leaving.map((l) => l.from).sort(), ['hand', 'offhand']);
  assert.equal(plan.warnings.length, 1);
});

test('planEquip: equipar na secundária tira a arma de duas mãos da principal', () => {
  const plan = planEquip(
    { hand: copy(id(1), bow) },
    'offhand',
    copy(id(3), buckler)
  );
  assert.equal(readSlot(plan.equipment.hand).kind, 'empty');
  assert.equal(readSlot(plan.equipment.offhand).kind, 'copy');
  assert.equal(plan.leaving[0].from, 'hand');
});

test('planEquip: troca simples devolve a peça antiga; texto antigo sai sem cópia', () => {
  const plan = planEquip({ head: 'Chapéu velho' }, 'head', copy(id(7), ring));
  assert.equal(plan.leaving[0].copy, null);
  assert.equal(plan.leaving[0].label, 'Chapéu velho');
});

// ── Inventário ──────────────────────────────────────────────

test('pacote: munição entra de packSize em packSize', () => {
  assert.equal(packOf(arrow), 10);
  assert.equal(packOf(potion), 1);
});

test('inventário: peça igual soma; refino ou nome próprio vira linha separada', () => {
  let lines = addToInventory([], { itemId: id(4), snapshot: potion, qty: 3 });
  lines = addToInventory(lines, { itemId: id(4), snapshot: potion, qty: 2 });
  assert.equal(lines.length, 1);
  assert.equal(lines[0].qty, 5);
  lines = addToInventory(lines, { itemId: id(2), snapshot: sword, refine: 1 });
  lines = addToInventory(lines, {
    itemId: id(2),
    snapshot: sword,
    customName: 'Aurora',
  });
  lines = addToInventory(lines, { itemId: id(2), snapshot: sword });
  assert.equal(lines.length, 4);
  assert.equal(lineKey(lines[1]) === lineKey(lines[2]), false);
});

test('inventário: quantidade 0 fica na linha (sai ao salvar); negativo vira 0', () => {
  const lines = addToInventory([], { itemId: id(4), snapshot: potion, qty: 3 });
  const key = lineKey(lines[0]);
  assert.equal(setLineQty(lines, key, 0)[0].qty, 0);
  assert.equal(setLineQty(lines, key, -4)[0].qty, 0);
  assert.equal(setLineQty(lines, key, 7)[0].qty, 7);
});

test('grupos do inventário', () => {
  const g = (snapshot: IItemSnapshot, extra = {}) =>
    groupOf({ itemId: id(1), snapshot, qty: 1, ...extra });
  assert.equal(g(potion), 'consumable');
  assert.equal(g(arrow), 'ammo');
  assert.equal(g(snap({ kind: 'kit' })), 'gear');
  assert.equal(g(sword), 'copy');
  assert.equal(g(potion, { customName: 'x' }), 'copy');
  assert.equal(g(snap({ kind: 'grimoire' })), 'book');
});

// ── Texto ───────────────────────────────────────────────────

test('refino soma ao dano, à CA e ao bônus', () => {
  assert.equal(withRefine('d12 + DES + 6', 2), 'd12 + DES + 6 + 2');
  assert.equal(withRefine('12', 2), '14');
  assert.equal(withRefine('12', 0), '12');
  assert.equal(ruleLine(bow, 2), 'd12 + DES + 6 + 2');
  assert.equal(
    copyLabel({ snapshot: bow, refine: 2, customName: 'Vésper' }),
    'Vésper (Killer Bow +2)'
  );
  assert.equal(copyLabel({ snapshot: sword }), 'Long Sword');
});

// ── O que o servidor confere ────────────────────────────────

test('servidor: equipa e o retrato vem do catálogo, nunca do cliente', () => {
  const forged = snap({ name: 'Item Forjado', slots: ['head'], tier: 'S' });
  const out = sanitizeEquipment(
    {
      hand: {
        itemId: id(2),
        snapshot: forged,
        refine: 3,
        customName: ' Aurora ',
      },
    },
    {},
    catalog
  );
  const hand = out.hand as ISlotCopy;
  assert.equal(hand.snapshot.name, 'Long Sword');
  assert.equal(hand.refine, 3);
  assert.equal(hand.customName, 'Aurora');
});

test('servidor: espaço proibido pelos slots do item', () => {
  refuses(
    () =>
      sanitizeEquipment({ head: { itemId: id(2), refine: 0 } }, {}, catalog),
    /não cabe em Cabeça/
  );
  refuses(
    () => sanitizeEquipment({ head: { itemId: id(4) } }, {}, catalog),
    /não cabe/
  );
});

test('servidor: duas mãos só na principal, e a secundária fica vazia', () => {
  refuses(
    () => sanitizeEquipment({ offhand: { itemId: id(1) } }, {}, catalog),
    /não cabe em Mão secundária/
  );
  refuses(
    () =>
      sanitizeEquipment(
        { hand: { itemId: id(1) }, offhand: { itemId: id(3) } },
        {},
        catalog
      ),
    /duas mãos/
  );
});

test('duas armas: arma de uma mão não Versátil vai na secundária', () => {
  assert.equal(fitsSlot(dagger, 'hand'), true);
  assert.equal(fitsSlot(dagger, 'offhand'), true);
  assert.equal(fitsSlot(spear, 'hand'), true);
  assert.equal(fitsSlot(spear, 'offhand'), false);
  assert.equal(fitsSlot(bow, 'offhand'), false);
  assert.equal(fitsSlot(ring, 'offhand'), false);
  const out = sanitizeEquipment(
    { hand: { itemId: id(8) }, offhand: { itemId: id(2) } },
    {},
    catalog
  );
  assert.equal((out.offhand as ISlotCopy).itemId, id(2));
  refuses(
    () => sanitizeEquipment({ offhand: { itemId: id(9) } }, {}, catalog),
    /não cabe em Mão secundária/
  );
  refuses(
    () =>
      sanitizeEquipment(
        { hand: { itemId: id(1) }, offhand: { itemId: id(8) } },
        {},
        catalog
      ),
    /duas mãos/
  );
  const plan = planEquip(
    { hand: copy(id(1), bow) },
    'offhand',
    copy(id(8), dagger)
  );
  assert.equal(readSlot(plan.equipment.hand).kind, 'empty');
  assert.equal(readSlot(plan.equipment.offhand).kind, 'copy');
});

test('inventário: equipável entra, com refino e nome próprio; serviço não', () => {
  const out = sanitizeEquipment(
    {
      inventory: [
        { itemId: id(2), qty: 1 },
        { itemId: id(2), qty: 1, refine: 2, customName: 'Aurora' },
        { itemId: id(3), qty: 2 },
      ],
    },
    {},
    catalog
  );
  const lines = out.inventory as {
    itemId: string;
    refine?: number;
    customName?: string;
  }[];
  assert.equal(lines.length, 3);
  assert.equal(lines[1].refine, 2);
  assert.equal(lines[1].customName, 'Aurora');
  refuses(
    () =>
      sanitizeEquipment(
        { inventory: [{ itemId: id(6), qty: 1 }] },
        {},
        catalog
      ),
    /serviço/
  );
});

test('servidor: refino inteiro de 0 a 9 e só em equipável', () => {
  for (const refine of [10, -1, 1.5, '3', NaN]) {
    refuses(
      () => sanitizeEquipment({ hand: { itemId: id(2), refine } }, {}, catalog),
      /refino/i
    );
  }
  refuses(
    () =>
      sanitizeEquipment(
        { inventory: [{ itemId: id(4), qty: 1, refine: 2 }] },
        {},
        catalog
      ),
    /não tem refino/
  );
  const ok = sanitizeEquipment(
    { hand: { itemId: id(2), refine: 9 } },
    {},
    catalog
  );
  assert.equal((ok.hand as ISlotCopy).refine, 9);
});

test('servidor: quantidade inteira; 0 tira a linha; negativo e fracionado recusam', () => {
  for (const qty of [-1, 1.5, '2', undefined, NaN]) {
    refuses(
      () =>
        sanitizeEquipment({ inventory: [{ itemId: id(4), qty }] }, {}, catalog),
      /quantidade/
    );
  }
  const out = sanitizeEquipment(
    {
      inventory: [
        { itemId: id(4), qty: 0 },
        { itemId: id(5), qty: 20 },
      ],
    },
    {},
    catalog
  );
  const lines = out.inventory as { itemId: string; qty: number }[];
  assert.equal(lines.length, 1);
  assert.equal(lines[0].qty, 20);
});

test('servidor: serviço e item inexistente recusados no inventário', () => {
  refuses(
    () =>
      sanitizeEquipment(
        { inventory: [{ itemId: id(6), qty: 1 }] },
        {},
        catalog
      ),
    /serviço/
  );
  refuses(
    () =>
      sanitizeEquipment(
        { inventory: [{ itemId: id(99), qty: 1 }] },
        {},
        catalog
      ),
    /não existe/
  );
  refuses(
    () => sanitizeEquipment({ hand: { itemId: 'abc' } }, {}, catalog),
    /inválido/
  );
});

test('servidor: texto livre num espaço recusado; o texto antigo igual passa', () => {
  refuses(
    () => sanitizeEquipment({ head: 'Chapéu' }, {}, catalog),
    /não aceita texto livre/
  );
  const stored = { head: 'Chapéu', feet: { name: 'Botas', description: 'x' } };
  const out = sanitizeEquipment(
    { head: 'Chapéu', feet: { name: 'Botas', description: 'x' } },
    stored,
    catalog
  );
  assert.equal(out.head, 'Chapéu');
  refuses(
    () => sanitizeEquipment({ head: 'Chapéu novo' }, stored, catalog),
    /texto livre/
  );
});

test('servidor: ao criar, o texto dos espaços (importação do fórum) é aceito', () => {
  const out = sanitizeEquipment(
    { head: 'Chapéu', feet: { name: 'Botas', description: 'x' } },
    null,
    catalog,
    { allowLegacyText: true }
  );
  assert.equal(out.head, 'Chapéu');
  assert.deepEqual(out.feet, { name: 'Botas', description: 'x' });
  // ainda assim, uma cópia forjada não passa
  refuses(
    () =>
      sanitizeEquipment({ head: { itemId: id(2) } }, null, catalog, {
        allowLegacyText: true,
      }),
    /não cabe/
  );
});

test('servidor: item que já estava na ficha passa mesmo fora do catálogo', () => {
  const gone = copy(id(50), snap({ name: 'Relíquia', slots: ['head'] }), 1);
  const storedLine = {
    itemId: id(51),
    snapshot: snap({ name: 'Elixir' }),
    qty: 2,
  };
  const stored = { head: gone, inventory: [storedLine] };
  // nada mudou: passa; o retrato guardado se mantém (não vem do cliente)
  const out = sanitizeEquipment(
    {
      head: { itemId: id(50), refine: 1, snapshot: snap({ name: 'Forjado' }) },
      inventory: [{ itemId: id(51), qty: 2 }],
    },
    stored,
    new Map()
  );
  assert.equal((out.head as ISlotCopy).snapshot.name, 'Relíquia');
  assert.equal(
    (out.inventory as { snapshot: IItemSnapshot }[])[0].snapshot.name,
    'Elixir'
  );
  // mexer no refino e diminuir a quantidade também passa
  const out2 = sanitizeEquipment(
    {
      head: { itemId: id(50), refine: 4 },
      inventory: [{ itemId: id(51), qty: 1 }],
    },
    stored,
    new Map()
  );
  assert.equal((out2.head as ISlotCopy).refine, 4);
  // um item gone que NÃO estava na ficha não entra
  refuses(
    () => sanitizeEquipment({ head: { itemId: id(52) } }, stored, new Map()),
    /não existe/
  );
});

test('servidor: o que sai de um espaço pode ir para o inventário sem o catálogo', () => {
  const relic = snap({ name: 'Relíquia', slots: ['head'] });
  const stored = { head: copy(id(50), relic) };
  const out = sanitizeEquipment(
    { head: null, inventory: [{ itemId: id(50), qty: 1 }] },
    stored,
    new Map()
  );
  assert.equal(out.head, null);
  assert.equal(
    (out.inventory as { snapshot: IItemSnapshot }[])[0].snapshot.name,
    'Relíquia'
  );
});

test('servidor: chave ausente preserva; null esvazia; nome próprio limitado', () => {
  const stored = {
    hand: copy(id(2), sword),
    inventory: [{ itemId: id(4), snapshot: potion, qty: 1 }],
  };
  const out = sanitizeEquipment({ gil: 5 }, stored, catalog);
  assert.equal((out.hand as ISlotCopy).snapshot.name, 'Long Sword');
  assert.equal((out.inventory as unknown[]).length, 1);
  assert.equal(out.gil, 5);
  assert.equal(sanitizeEquipment({ hand: null }, stored, catalog).hand, null);
  refuses(
    () =>
      sanitizeEquipment(
        { hand: { itemId: id(2), customName: 'x'.repeat(41) } },
        {},
        catalog
      ),
    /no máximo/
  );
});

test('servidor: linhas iguais se fundem; collectItemIds acha os ids', () => {
  const body = {
    hand: { itemId: id(2) },
    inventory: [
      { itemId: id(4), qty: 1 },
      { itemId: id(4), qty: 2 },
    ],
  };
  assert.deepEqual(collectItemIds(body).sort(), [id(2), id(4)]);
  const out = sanitizeEquipment(body, {}, catalog);
  const lines = out.inventory as { qty: number }[];
  assert.equal(lines.length, 1);
  assert.equal(lines[0].qty, 3);
});

// ── Mochila antiga ──────────────────────────────────────────

const view = (name: string, kind: IItemView['kind'] = 'gear') =>
  ({ _id: name, name, kind }) as unknown as IItemView;

test('mochila: lê quantidades nos formatos comuns', () => {
  assert.deepEqual(parseBackpackLine('Potion x3'), { name: 'Potion', qty: 3 });
  assert.deepEqual(parseBackpackLine('Fire Arrow (10)'), {
    name: 'Fire Arrow',
    qty: 10,
  });
  assert.deepEqual(parseBackpackLine('2x Antidote'), {
    name: 'Antidote',
    qty: 2,
  });
  assert.deepEqual(parseBackpackLine('Mapa mundo'), {
    name: 'Mapa mundo',
    qty: 1,
  });
});

test('mochila: só bate com o catálogo; serviço nunca; o resto fica', () => {
  const items = [
    view('Potion', 'consumable'),
    view('Mapa mundo'),
    view('Refeição barata', 'service'),
  ];
  const text =
    'Potion x3; Corda extra de 10m; mapa MUNDO; Refeição barata\nCarta da guilda';
  const matches = matchBackpack(text, items);
  assert.deepEqual(
    matches.map((m) => [m.line, m.item.name, m.qty]),
    [
      ['Potion x3', 'Potion', 3],
      ['mapa MUNDO', 'Mapa mundo', 1],
    ]
  );
  assert.equal(
    backpackWithout(
      text,
      matches.map((m) => m.line)
    ),
    'Corda extra de 10m; Refeição barata\nCarta da guilda'
  );
});

// ── Auditoria ───────────────────────────────────────────────

test('auditoria: espaço e inventário viram linhas legíveis', () => {
  const changes = diffSheet(
    {
      equipment: {
        gil: 10,
        backpack: 'Corda',
        hand: copy(id(2), sword),
        head: 'Chapéu',
        inventory: [{ itemId: id(4), snapshot: potion, qty: 2 }],
      },
    },
    {
      equipment: {
        gil: 10,
        backpack: 'Corda e fita',
        hand: { ...copy(id(1), bow, 2), customName: 'Vésper' },
        head: null,
        inventory: [
          { itemId: id(4), snapshot: potion, qty: 3 },
          { itemId: id(5), snapshot: arrow, qty: 20 },
        ],
      },
    }
  );
  const byLabel = Object.fromEntries(changes.map((c) => [c.label, c]));
  assert.deepEqual(
    [
      byLabel['Equipamento · Mão principal'].before,
      byLabel['Equipamento · Mão principal'].after,
    ],
    ['Long Sword', 'Vésper (Killer Bow +2)']
  );
  assert.deepEqual(
    [
      byLabel['Equipamento · Cabeça'].before,
      byLabel['Equipamento · Cabeça'].after,
    ],
    ['Chapéu', null]
  );
  assert.deepEqual(
    [
      byLabel['Inventário · Potion'].before,
      byLabel['Inventário · Potion'].after,
    ],
    ['×2', '×3']
  );
  assert.deepEqual(
    [
      byLabel['Inventário · Fire Arrow'].before,
      byLabel['Inventário · Fire Arrow'].after,
    ],
    [null, '×20']
  );
  assert.equal(byLabel['Anotações'].after, 'Corda e fita');
  assert.equal(
    changes.some((c) => c.path.includes('snapshot')),
    false
  );
});

test('auditoria: refino e remoção do inventário aparecem; sem mudança, nada', () => {
  const line = { itemId: id(2), snapshot: sword, qty: 1, refine: 1 };
  const changes = diffSheet(
    { equipment: { inventory: [line], hand: copy(id(2), sword, 1) } },
    { equipment: { inventory: [], hand: copy(id(2), sword, 2) } }
  );
  const labels = changes.map((c) => [c.label, c.before, c.after]);
  assert.deepEqual(labels, [
    ['Equipamento · Mão principal', 'Long Sword +1', 'Long Sword +2'],
    ['Inventário · Long Sword +1', '×1', '×0'],
  ]);
  assert.deepEqual(
    diffSheet(
      { equipment: { hand: copy(id(2), sword, 1) } },
      { equipment: { hand: copy(id(2), sword, 1) } }
    ),
    []
  );
});

test('retrato: guarda todos os campos de dado do item', () => {
  const item = {
    _id: id(9),
    name: 'Grimório',
    slug: 'grimorio',
    kind: 'gear',
    categoryId: 'c',
    categoryKey: 'k',
    categoryName: 'K',
    shop: 's',
    tier: null,
    tierRaw: null,
    enhancementBonus: null,
    price: 500,
    availability: 3,
    description: 'd',
    icon: null,
    slots: [],
    twoHanded: false,
    properties: [],
    weapon: null,
    armor: null,
    target: null,
    extra: {},
    packSize: null,
    effects: [],
    notes: [],
    contents: [{ name: 'Fogo' }],
    curatedFields: ['x'],
    warnings: [],
    flags: ['f'],
    sourceTopic: 't',
  } as unknown as IItemView;
  const s = buildSnapshot(item, null, []) as unknown as Record<string, unknown>;
  assert.equal(s.price, 500);
  assert.equal(s.availability, 3);
  assert.deepEqual(s.contents, [{ name: 'Fogo' }]);
  for (const key of ['curatedFields', 'warnings', 'flags', 'source']) {
    assert.equal(key in s, false);
  }
});

test('retrato: o efeito nomeado leva a mecânica; cópia antiga vale []', () => {
  const mech = [{ type: 'damage', dice: '1d6', element: 'fogo' }] as const;
  const item = {
    _id: id(9),
    name: 'Espada',
    slug: 'espada',
    kind: 'weapon',
    categoryId: 'c1',
    categoryKey: 'k',
    categoryName: 'K',
    tier: null,
    enhancementBonus: null,
    slots: ['hand'],
    twoHanded: false,
    properties: [],
    weapon: null,
    armor: null,
    extra: {},
    effects: [
      {
        type: 'ref',
        scope: 'efeitosMelee',
        forumKey: 'f',
        name: 'Flamejante',
        effectId: 'efeitosMelee.flamejante',
      },
      {
        type: 'ref',
        scope: 'efeitosMelee',
        forumKey: 'g',
        name: 'Sem mecânica',
        effectId: 'efeitosMelee.sem',
      },
    ],
    notes: [],
    contents: null,
  } as unknown as IItemView;
  const catalog = {
    categories: [{ _id: 'c1', banner: null }],
    effects: [
      {
        key: 'efeitosMelee.flamejante',
        scope: 'efeitosMelee',
        name: 'Flamejante',
        description: 'd',
        mechanics: [...mech],
      },
      {
        key: 'efeitosMelee.sem',
        scope: 'efeitosMelee',
        name: 'Sem',
        description: 'd',
        mechanics: [],
      },
    ],
  } as unknown as Pick<ICatalog, 'categories' | 'effects'>;
  const s = snapshotFromCatalog(catalog, item);
  assert.deepEqual(s.namedEffects[0].mechanics, mech);
  assert.deepEqual(s.namedEffects[1].mechanics, []);
  // Cópia antiga, sem o campo, continua legível.
  const old = snap({
    namedEffects: [{ key: 'k', scope: 's', name: 'n', description: 'd' }],
  });
  assert.deepEqual(old.namedEffects[0].mechanics ?? [], []);
});

test('bônus mostrado: arma e armadura pelo +N, escudo só pelo refino', () => {
  const weaponWith = (bonus: number, enhancementBonus: number | null) =>
    snap({
      kind: 'weapon',
      tier: 'E',
      enhancementBonus,
      weapon: {
        damage: {
          count: 1,
          die: 10,
          abilities: ['dex'],
          bonus,
          raw: 'd10 + DEX',
        },
        range: null,
        extraRange: null,
        shots: null,
        reload: null,
      },
    });
  // Swift Rapier E: enhancementBonus nulo, +N zero. Não cai no tier.
  assert.equal(bonusOf(weaponWith(0, null)), 0);
  assert.equal(bonusOf(weaponWith(6, 6), 3), 9);
  const mail = snap({
    kind: 'armor',
    armor: { base: 16, addDex: false, dexCap: null, bonus: 3, raw: '16+3' },
  });
  assert.equal(bonusOf(mail, 2), 5);
  const shield = snap({
    kind: 'shield',
    tier: 'S',
    enhancementBonus: 2,
    armor: { base: null, addDex: false, dexCap: null, bonus: 2, raw: '+2' },
  });
  assert.equal(bonusOf(shield), 0);
  assert.equal(bonusOf(shield, 4), 4);
});

test('espaço antigo idêntico passa; alterado é recusado', () => {
  const stored = { head: { name: 'Chapéu', description: 'x' }, feet: 'Botas' };
  const out = sanitizeEquipment({ ...stored }, stored, new Map());
  assert.deepEqual(out.head, stored.head);
  assert.equal(out.feet, 'Botas');
  refuses(
    () => sanitizeEquipment({ feet: 'Outras' }, stored, new Map()),
    /texto livre/
  );
});

test('mochila: as linhas que sobram mantêm o separador original', () => {
  assert.equal(backpackWithout('A\nB\nC', ['B']), 'A\nC');
  assert.equal(backpackWithout('A; B\nC; D', ['A', 'D']), 'B\nC');
});

const robe = snap({ name: 'Silk Robe', kind: 'armor', slots: ['torso'] });
const line = (
  itemId: string,
  snapshot: IItemSnapshot,
  qty = 1,
  extra = {}
) => ({
  itemId,
  snapshot,
  qty,
  ...extra,
});

test('mover: os espaços que cabem são os únicos oferecidos', () => {
  assert.deepEqual(slotsFor(robe), ['torso']);
  assert.deepEqual(slotsFor(sword), ['hand', 'offhand']);
  assert.deepEqual(slotsFor(spear), ['hand']);
  assert.deepEqual(slotsFor(bow), ['hand']);
  assert.deepEqual(slotsFor(ring), ['accessory1', 'accessory2']);
  assert.deepEqual(slotsFor(potion), []);
  assert.deepEqual(slotsFor(meal), []);
});

test('mover: armadura da mochila vai ao torso e o que estava lá volta', () => {
  const old = snap({ name: 'Couro', kind: 'armor', slots: ['torso'] });
  const lines = [line(id(10), robe, 2), line(id(11), old, 0)];
  const plan = planEquipFromInventory(
    { torso: copy(id(11), old, 1) },
    lines,
    lineKey(lines[0]),
    'torso'
  );
  assert.ok(plan);
  assert.equal((plan.equipment.torso as ISlotCopy).snapshot.name, 'Silk Robe');
  const q = Object.fromEntries(plan.inventory.map((l) => [l.snapshot.name, l]));
  assert.equal(q['Silk Robe'].qty, 1);
  assert.equal(q['Couro'].qty, 1);
  assert.equal(q['Couro'].refine, 1);
  // não cabe: recusa
  assert.equal(
    planEquipFromInventory({}, lines, lineKey(lines[0]), 'head'),
    null
  );
});

test('mover: refino e nome próprio da cópia vão junto; a última unidade tira a linha', () => {
  const l = line(id(2), sword, 1, { refine: 3, customName: 'Aurora' });
  const plan = planEquipFromInventory({}, [l], lineKey(l), 'offhand');
  assert.ok(plan);
  const off = plan.equipment.offhand as ISlotCopy;
  assert.equal(off.refine, 3);
  assert.equal(off.customName, 'Aurora');
  assert.equal(plan.inventory.length, 0);
});

test('mover: arma de duas mãos libera a secundária para a mochila', () => {
  const l = line(id(1), bow);
  const plan = planEquipFromInventory(
    { hand: copy(id(2), sword), offhand: copy(id(3), buckler) },
    [l],
    lineKey(l),
    'hand'
  );
  assert.ok(plan);
  assert.equal(plan.equipment.offhand, null);
  const names = plan.inventory.map((x) => `${x.snapshot.name}×${x.qty}`).sort();
  assert.deepEqual(names, ['Buckler×1', 'Long Sword×1']);
  assert.ok(plan.warnings.length > 0);
  // sanitize aceita o resultado como está
  const out = sanitizeEquipment(
    { ...plan.equipment, inventory: plan.inventory },
    {
      hand: copy(id(2), sword),
      offhand: copy(id(3), buckler),
      inventory: [l],
    },
    new Map()
  );
  assert.equal((out.hand as ISlotCopy).snapshot.name, 'Killer Bow');
});

test('mover: guardar na mochila leva refino e nome; soma na linha igual', () => {
  const c = { ...copy(id(2), sword, 2), customName: 'Aurora' };
  const plan = planStow({ hand: c }, [], 'hand');
  assert.ok(plan);
  assert.equal(plan.equipment.hand, null);
  assert.deepEqual(
    [plan.inventory[0].refine, plan.inventory[0].customName],
    [2, 'Aurora']
  );
  const more = planStow(
    { hand: copy(id(2), sword) },
    [line(id(2), sword, 0)],
    'hand'
  );
  assert.equal(more?.inventory[0].qty, 1);
  assert.equal(planStow({}, [], 'hand'), null);
});

test('mover: entre espaços, com troca de lugar quando cabe', () => {
  const eq = { hand: copy(id(2), sword), offhand: copy(id(8), dagger) };
  assert.deepEqual(moveTargets(eq, 'hand'), ['offhand']);
  const swap = planMoveSlot(eq, [], 'hand', 'offhand');
  assert.ok(swap);
  assert.equal((swap.equipment.hand as ISlotCopy).snapshot.name, 'Adaga');
  assert.equal(
    (swap.equipment.offhand as ISlotCopy).snapshot.name,
    'Long Sword'
  );
  assert.equal(swap.inventory.length, 0);
  // destino ocupado por escudo: não cabe na principal, vai para a mochila
  const sh = planMoveSlot(
    { hand: copy(id(2), sword), offhand: copy(id(3), buckler) },
    [],
    'hand',
    'offhand'
  );
  assert.equal(sh?.equipment.hand, null);
  assert.equal(sh?.inventory[0].snapshot.name, 'Buckler');
  // duas mãos e Versátil nunca vão para a secundária
  assert.equal(
    planMoveSlot({ hand: copy(id(1), bow) }, [], 'hand', 'offhand'),
    null
  );
  assert.equal(
    planMoveSlot({ hand: copy(id(9), spear) }, [], 'hand', 'offhand'),
    null
  );
});

test('servidor: mover entre inventário e espaço mantém o retrato e a soma', () => {
  const relic = snap({ name: 'Relíquia', slots: ['head'] });
  const stored = {
    inventory: [{ itemId: id(50), snapshot: relic, qty: 1, refine: 2 }],
  };
  // inventário -> espaço, fora do catálogo
  const out = sanitizeEquipment(
    { head: { itemId: id(50), refine: 2 }, inventory: [] },
    stored,
    new Map()
  );
  assert.equal((out.head as ISlotCopy).snapshot.name, 'Relíquia');
  assert.equal((out.head as ISlotCopy).refine, 2);
  // e de volta
  const back = sanitizeEquipment(
    { head: null, inventory: [{ itemId: id(50), qty: 1, refine: 2 }] },
    out,
    new Map()
  );
  assert.equal(back.head, null);
  assert.equal(readInventory(back.inventory)[0].snapshot.name, 'Relíquia');
  // não cabe no espaço: recusa
  refuses(
    () =>
      sanitizeEquipment(
        { torso: { itemId: id(50), refine: 2 } },
        stored,
        new Map()
      ),
    /não cabe/
  );
  // duplicar fora do catálogo: recusa; diminuir passa
  refuses(
    () =>
      sanitizeEquipment(
        {
          head: { itemId: id(50), refine: 2 },
          inventory: [{ itemId: id(50), qty: 1, refine: 2 }],
        },
        stored,
        new Map()
      ),
    /não está mais no catálogo/
  );
  sanitizeEquipment({ inventory: [] }, stored, new Map());
  // do catálogo, a soma pode subir
  sanitizeEquipment(
    { inventory: [{ itemId: id(4), qty: 5 }] },
    { inventory: [{ itemId: id(4), snapshot: potion, qty: 1 }] },
    catalog
  );
});

test('damageOf/ruleLine mostram as duas formas de uma arma com twoHand', () => {
  const d = (die: number, bonus: number, raw: string) => ({
    count: 1,
    die,
    abilities: ['str' as const],
    bonus,
    raw,
  });
  const w = snap({
    kind: 'weapon',
    weapon: {
      damage: d(8, 1, '1d8 + STR + 1'),
      twoHand: d(10, 0, '1d10 + STR + 0'),
      range: null,
      extraRange: null,
      shots: null,
      reload: null,
    },
  });
  assert.equal(damageOf(w), '1d8 + FOR + 1 / 1d10 + FOR + 0');
  assert.equal(ruleLine(w), damageOf(w));
  const plain = snap({
    kind: 'weapon',
    weapon: { ...w.weapon!, twoHand: null },
  });
  assert.equal(damageOf(plain), '1d8 + FOR + 1');
});

console.log(`\n${passed} passed`);
