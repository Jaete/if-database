/**
 * Leitor do texto de itens das fichas antigas (regras puras):
 * `npm run test:legacyitems`. Sem banco. Os textos vêm de fichas reais.
 */
import assert from 'node:assert/strict';
import {
  matchEntry,
  nameTokens,
  parseLegacyText,
  planLegacySheet,
  proposeEntry,
} from '../lib/legacyItemParser';
import type { IItemView } from '../lib/itemCatalog';
import type { ItemSlot } from '../db/items/item.d';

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

// ─── Catálogo de teste ─────────────────────────────────────────────────────

let seq = 0;
interface IMk {
  tier?: string;
  slots?: ItemSlot[];
  twoHanded?: boolean;
  category?: string;
  dmg?: { raw: string; bonus?: number };
  armor?: { raw: string; bonus: number };
  price?: number;
}
const mk = (name: string, kind: IItemView['kind'], o: IMk = {}): IItemView =>
  ({
    _id: `id-${(seq += 1)}-${name}`,
    name,
    slug: name.toLowerCase().replace(/\W+/g, '-'),
    kind,
    categoryId: 'c',
    categoryKey: o.category ?? `t:${kind}`,
    categoryName: o.category ?? kind,
    shop: 't',
    tier: o.tier ?? null,
    tierRaw: null,
    enhancementBonus: null,
    price: o.price ?? null,
    availability: null,
    description: null,
    icon: null,
    slots: o.slots ?? [],
    twoHanded: o.twoHanded ?? false,
    properties: [],
    weapon: o.dmg
      ? {
          damage: {
            count: 0,
            die: null,
            abilities: [],
            bonus: o.dmg.bonus ?? 0,
            raw: o.dmg.raw,
          },
          range: null,
          extraRange: null,
          shots: null,
          reload: null,
        }
      : null,
    armor: o.armor
      ? {
          base: null,
          addDex: false,
          dexCap: null,
          bonus: o.armor.bonus,
          raw: o.armor.raw,
        }
      : null,
    target: null,
    extra: {},
    packSize: null,
    effects: [],
    notes: [],
    contents: null,
  }) as unknown as IItemView;

const HAND: ItemSlot[] = ['hand'];
const TWO: ItemSlot[] = ['hand', 'offhand'];
const catalog = [
  mk('Valiant', 'weapon', {
    tier: 'F',
    slots: HAND,
    category: 't17:pistolas',
    dmg: { raw: 'd8 + dex' },
  }),
  mk('Valiant', 'weapon', {
    tier: 'F',
    slots: TWO,
    twoHanded: true,
    category: 't17:rifles',
    dmg: { raw: '12' },
  }),
  mk('Bismarck', 'weapon', {
    tier: 'E',
    slots: HAND,
    category: 't17:pistolas',
    dmg: { raw: 'd8 + dex + 1', bonus: 1 },
  }),
  mk('Bismarck', 'weapon', {
    tier: 'B',
    slots: TWO,
    twoHanded: true,
    category: 't17:rifles',
    dmg: { raw: '12 + 4', bonus: 4 },
  }),
  mk('Executioner', 'weapon', {
    tier: 'E',
    slots: TWO,
    twoHanded: true,
    category: 't17:fuzil',
    dmg: { raw: '10 + 1', bonus: 1 },
  }),
  mk('Silver Rifle', 'weapon', {
    tier: 'E',
    slots: TWO,
    twoHanded: true,
    category: 't17:rifles',
    dmg: { raw: '12 + 1', bonus: 1 },
  }),
  mk('Silk Robe', 'armor', {
    tier: 'C',
    slots: ['torso'],
    armor: { raw: '10 + Dex + 3', bonus: 3 },
  }),
  mk('Bronze Armor', 'armor', {
    tier: 'E',
    slots: ['torso'],
    armor: { raw: '16+1', bonus: 1 },
  }),
  mk('Leather Outfit', 'armor', {
    tier: 'F',
    slots: ['torso'],
    armor: { raw: '12 + Dex (max 2)', bonus: 0 },
  }),
  mk('Buckler', 'shield', {
    tier: 'F',
    slots: ['offhand'],
    armor: { raw: '+2', bonus: 2 },
  }),
  mk('Mythril Sword', 'weapon', {
    tier: 'D',
    slots: HAND,
    price: 1100,
    dmg: { raw: 'd10 + for +2', bonus: 2 },
  }),
  mk('Swift Rapier', 'weapon', {
    tier: 'E',
    slots: HAND,
    dmg: { raw: 'd10 + DEX' },
  }),
  mk('Longbow', 'weapon', {
    tier: 'F',
    slots: TWO,
    twoHanded: true,
    dmg: { raw: 'd12 + dex' },
  }),
  mk('Dirk', 'weapon', { tier: 'F', slots: HAND, dmg: { raw: 'd8 + *' } }),
  mk('Rod of Darkness', 'weapon', { tier: 'F', slots: HAND }),
  mk('Old [x]', 'weapon', { tier: 'F', slots: TWO, twoHanded: true }),
  mk('Silver [x]', 'weapon', { tier: 'E', slots: TWO, twoHanded: true }),
  mk('Potion', 'consumable', { tier: 'F' }),
  mk('Hi-potion', 'consumable', { tier: 'F' }),
  mk('Dream Darts', 'thrown', { tier: 'D' }),
  mk('Kit de Alquimista', 'kit'),
  mk('Kit de Sacerdote', 'kit'),
  mk('Kit de Escalada', 'gear'),
  mk('Kit de Armeiro', 'kit'),
  mk('Kit de Aventureiro', 'kit'),
  mk('Binóculos', 'gear'),
  mk('Livros de Referência', 'gear'),
  mk('Corda de 30m', 'gear'),
  mk('Pena e Tinta', 'gear'),
  mk('Documentos Oficiais', 'gear'),
  mk('Ração de Emergência', 'gear'),
  mk('Martelo de Ferreiro', 'gear'),
  mk('Dado Oogie Boogie', 'event'),
  mk('Grimório do Necromante Iniciante', 'grimoire'),
  mk('Refeição barata', 'service'),
  mk('Silk Robe Dourada', 'armor', { slots: ['torso'] }),
];
const byId = (id: string | null) => catalog.find((i) => i._id === id);
const one = (text: string, slotHint?: ItemSlot) => {
  const [entry] = parseLegacyText(text, { slotHint });
  return proposeEntry(entry, catalog, slotHint ?? 'backpack');
};

// ─── Quebra e leitura de uma linha ─────────────────────────────────────────

test('nameTokens ignora acento, caixa, artigo e plural', () => {
  assert.deepEqual(nameTokens('Livros de Referência'), ['livro', 'referencia']);
  assert.deepEqual(nameTokens('Binóculos'), nameTokens('binoculo'));
});

test('quantidade: "x5", "Potion  x5", número por extenso, "10 Pitons"', () => {
  assert.equal(parseLegacyText('Potion  x5')[0].qty, 5);
  assert.equal(parseLegacyText('Quatro Potion (Restaura 2d5)')[0].qty, 4);
  assert.equal(
    parseLegacyText('Seis Dream Darts (Dardos Soníferos) [D6 + Sleep]')[0].qty,
    6
  );
  assert.equal(parseLegacyText('2x Antidote')[0].qty, 2);
  assert.equal(parseLegacyText('Orelha de Goblin x2')[0].qty, 2);
  assert.equal(parseLegacyText('10 Pitons')[0].qty, 10);
  assert.equal(parseLegacyText('Um Cantil')[0].qty, 1);
  assert.equal(
    parseLegacyText('Uma Mochila com 10 metros de corda de seda')[0].qty,
    1
  );
});

test('tier e fórmula: "Tier E [10 + 1]", "Tier 3", "(D10+Dex)"', () => {
  const a = parseLegacyText('Executioner, Tier E [10 + 1]')[0];
  assert.equal(a.name, 'Executioner');
  assert.equal(a.tier, 'E');
  assert.equal(a.formula, '10 + 1');
  assert.equal(parseLegacyText('Mythril Sword Tier 3')[0].tier, 'D');
  assert.equal(parseLegacyText('Bronze Armor Tier 2')[0].tier, 'E');
  assert.equal(parseLegacyText('Long Bow (D10+Dex)')[0].formula, 'D10+Dex');
});

test('refino colado no nome e pontuação final', () => {
  const e = parseLegacyText(
    'Rapieira Rápida +1 (1d8 + Modificador Dex + 1)'
  )[0];
  assert.equal(e.name, 'Rapieira Rápida');
  assert.equal(e.refine, 1);
  assert.equal(
    parseLegacyText('Um Silk Robe. [10 + DEX + 3]')[0].name,
    'Silk Robe'
  );
});

test('seções e detalhes: Valor/Dano colam na entrada, "Uso Único" também', () => {
  const entries = parseLegacyText(
    'Mythril Sword Tier 3\nValor: 1.100\nDano: 1d10 + For +2\n\nPotion  x5\nValor: 50 Cada\nUso Único\nRestaura: 2d5HP'
  );
  assert.equal(entries.length, 2);
  assert.equal(entries[0].price, 1100);
  assert.equal(entries[0].formula, '1d10 + For +2');
  assert.equal(entries[1].details.length, 3);
});

test('descrição sem rótulo cola num nome curto; lista com parênteses não', () => {
  const kit = parseLegacyText(
    'Abridor de Fogo\nFerramenta para acender fogo em qualquer condição. (15 Gil)\n\nRoupas Elegantes'
  );
  assert.equal(kit.length, 2);
  assert.equal(kit[0].details.length, 1);
  const list = parseLegacyText(
    'Um Cantil\nUma Flauta Vermelha com detalhes brancos, escrito "Pituxinho"'
  );
  assert.equal(list.length, 2);
});

test('mochila com ";" (importação do fórum) e propriedades coladas', () => {
  const entries = parseLegacyText(
    'Rod of Darkness:; Mágico; Duas Mãos; Robe:; Marlboro do pai'
  );
  assert.deepEqual(
    entries.map((e) => e.name),
    ['Rod of Darkness', 'Robe', 'Marlboro do pai']
  );
});

test('rótulo de espaço, Gil e cabeçalho de seção', () => {
  const e = parseLegacyText(
    'Gil: 1100\nArmas:\n- Dirk (D6+Dex)\nBraço Esquerdo: Bismarck (d8 + Modificador Dex + 1)\nAcessório 3: Anel'
  );
  assert.equal(e[0].kind, 'gil');
  assert.equal(e[1].section, 'weapons');
  assert.equal(e[2].slotHint, 'offhand');
  assert.equal(e[3].slotHint, 'unknown-slot');
});

test('bloco de descrição depois do traço cola no item já listado', () => {
  const entries = parseLegacyText(
    'Dado do Oogie Boogie\n--------\nDado do Oogie Boogie:\nDescrição: Um dado verde.\nEfeito: Uma vez por dia; rola.'
  );
  assert.equal(entries.length, 1);
  assert.ok(entries[0].lines.includes('Descrição: Um dado verde.'));
});

// ─── Casamento ─────────────────────────────────────────────────────────────

test('nome exato: alta confiança', () => {
  const p = one('Binóculos (Lentes para observar e analisar a distância)');
  assert.equal(byId(p.match)?.name, 'Binóculos');
  assert.equal(p.confidence, 1);
  assert.equal(p.band, 'high');
});

test('sem acento, caixa ou artigo, singular ou plural', () => {
  assert.equal(byId(one('binoculos').match)?.name, 'Binóculos');
  assert.equal(byId(one('Uma pena e tinta').match)?.name, 'Pena e Tinta');
  assert.equal(
    byId(one('Livro de Referência').match)?.name,
    'Livros de Referência'
  );
  assert.equal(
    byId(one('Dado do Oogie Boogie').match)?.name,
    'Dado Oogie Boogie'
  );
});

test('"Long Bow" casa com Longbow (nome sem espaço)', () => {
  assert.equal(byId(one('Long Bow (D10+Dex)').match)?.name, 'Longbow');
});

test('português: Rapieira Rápida é Swift Rapier (dúvida)', () => {
  const p = one(
    'Braço Direito: Rapieira Rápida +1 (1d8 + Modificador Dex + 1)'
  );
  assert.equal(byId(p.match)?.name, 'Swift Rapier');
  assert.equal(p.band, 'doubt');
  assert.equal(p.target, 'hand');
  assert.equal(p.refine, 1);
});

test('aproximação com dúvida: Kit de Alquimia, Grimório do Necromante', () => {
  const kit = one('Kit de Alquimia');
  assert.equal(byId(kit.match)?.name, 'Kit de Alquimista');
  assert.equal(kit.band, 'doubt');
  const grimoire = one('Grimório do Necromante');
  assert.equal(byId(grimoire.match)?.name, 'Grimório do Necromante Iniciante');
  assert.equal(grimoire.band, 'doubt');
  assert.equal(
    byId(one('Pacote de sacerdote: Inclui uma mochila, um').match)?.name,
    'Kit de Sacerdote'
  );
});

test('apelido por modelo "[x]": Old Lyra vira Old [x] com nome próprio', () => {
  const p = one('Old Lyra (D8+Car)');
  assert.equal(byId(p.match)?.name, 'Old [x]');
  assert.equal(p.customName, 'Old Lyra');
});

test('nunca inventa: nome com termo a mais não casa', () => {
  for (const text of [
    'Potion Re-Life',
    'Poção Re-Life',
    'Um Martelo',
    'Robe:',
    'Três Rações de Viagem',
    'Um livro de etiqueta',
    'Marlboro do pai',
    'Pedra Purpúra',
  ]) {
    const p = one(text);
    assert.equal(p.match, null, text);
    assert.equal(p.target, 'notes', text);
  }
  assert.ok(one('Um Martelo').candidates.length > 0);
});

test('serviço não vira inventário', () => {
  assert.equal(one('Refeição barata').target, 'notes');
});

test('nome repetido: "Pistola de Aprendiz [Valiant], Tier F [D8 + DEX]" é a pistola', () => {
  const p = one('Pistola de Aprendiz [Valiant], Tier F [D8 + DEX]');
  assert.equal(byId(p.match)?.categoryKey, 't17:pistolas');
  assert.equal(p.customName, 'Pistola de Aprendiz');
  assert.ok(p.confidence >= 0.9);
});

test('nome repetido: Bismarck com d8 + Dex + 1 é a pistola', () => {
  const p = one('Braço Esquerdo: Bismarck (d8 + Modificador Dex + 1)');
  assert.equal(byId(p.match)?.categoryKey, 't17:pistolas');
  assert.equal(p.refine, 0);
});

test('nome repetido sem pista: fica ambíguo e nas Anotações', () => {
  const found = matchEntry(
    {
      name: 'Valiant',
      alt: [],
      tier: null,
      formula: null,
      price: null,
      raw: 'Valiant',
    },
    catalog
  );
  assert.equal(found.chosen, null);
  assert.ok(found.notes[0].startsWith('ambíguo'));
});

test('tier do texto diferente do catálogo tira confiança e avisa', () => {
  const p = one('Executioner, Tier C [10 + 1]');
  assert.ok(p.confidence < 1);
  assert.ok(p.warnings.some((w) => w.includes('tier')));
});

// ─── Refino e quantidade ───────────────────────────────────────────────────

test('o +N do tier não é refino: Mythril Sword com 1d10 + For +2', () => {
  const p = one('Mythril Sword Tier 3\nValor: 1.100\nDano: 1d10 + For +2');
  assert.equal(p.refine, 0);
  assert.equal(p.confidence, 1);
});

test('fórmula acima do catálogo vira refino; sem fórmula o +N é refino com aviso', () => {
  assert.equal(one('Dirk +2').refine, 2);
  assert.ok(one('Dirk +2').warnings.some((w) => w.includes('sem fórmula')));
  assert.equal(one('Silver Rifle, Tier E [12 + 3]').refine, 2);
  assert.equal(one('Silver Rifle +1').refine, 0);
});

test('peça equipável conta como 1 e refino em consumível é ignorado', () => {
  assert.equal(one('2x Dirk').qty, 1);
  const potion = one('Potion +2 x3');
  assert.equal(potion.refine, 0);
  assert.equal(potion.qty, 3);
});

// ─── A ficha ───────────────────────────────────────────────────────────────

const MERCURIO =
  'Armas:\n\nPistola de Aprendiz [Valiant], Tier F [D8 + DEX]\nExecutioner, Tier E [10 + 1]\nSilver Rifle, Tier E [12 + 1]\nSeis Dream Darts (Dardos Soníferos) [D6 + Sleep]\nMunição Normal\n\nArmadura:\n\nUm Silk Robe. [10 + DEX + 3]\n\nPoções:\n\nQuatro Potion (Restaura 2d5)\nPotion Re-Life\n\nDiversos:\n\nKit de Escalada (Equipamentos para escalada)\nKit de Armeiro (Componentes)\nBinóculos (Lentes)\nLivros de Referência (Sobre diversas matérias)\nUma Mochila com 10 metros de corda de seda\nPedra Purpúra\nDado do Oogie Boogie\n-------------------------------------------------\nPotion Re-Life:\nEfeito: Recupera toda a vida.\nColateral: glitter por 3 dias!\n\nDado do Oogie Boogie:\nDescrição: Um dado verde.';

test('Mercúrio: arma inferida na mão, armadura no torso, resto no inventário', () => {
  const plan = planLegacySheet({ backpack: MERCURIO }, catalog);
  const find = (raw: string) =>
    plan.proposals.find((p) => p.raw.startsWith(raw))!;
  assert.equal(find('Pistola').target, 'hand');
  assert.equal(find('Pistola').slotBasis, 'inferred');
  assert.equal(find('Executioner').target, 'inventory');
  assert.equal(find('Silver Rifle').target, 'inventory');
  assert.equal(find('Um Silk Robe').target, 'torso');
  assert.equal(find('Seis Dream').qty, 6);
  assert.equal(find('Quatro Potion').qty, 4);
  assert.equal(find('Potion Re-Life').target, 'notes');
  assert.equal(find('Dado do Oogie').target, 'inventory');
});

test('Mercúrio: o texto que sobra mantém o que não casou, com seus detalhes', () => {
  const after = planLegacySheet({ backpack: MERCURIO }, catalog).backpackAfter;
  assert.ok(after.includes('Potion Re-Life'));
  assert.ok(after.includes('Efeito: Recupera toda a vida.'));
  assert.ok(after.includes('Munição Normal'));
  assert.ok(after.includes('Pedra Purpúra'));
  assert.ok(!after.includes('Executioner'));
  assert.ok(!after.includes('Armadura:'));
  assert.ok(!after.includes('Descrição: Um dado verde.'));
});

test('espaço já ocupado por item do catálogo não é tocado', () => {
  const taken = {
    itemId: 'x',
    snapshot: { name: 'Valiant' },
    refine: 0,
  };
  const plan = planLegacySheet({ hand: taken, backpack: MERCURIO }, catalog);
  assert.equal(
    plan.proposals.find((p) => p.raw.startsWith('Pistola'))!.target,
    'inventory'
  );
});

test('espaços em texto: string e { name, description }', () => {
  const plan = planLegacySheet(
    {
      hand: 'Dirk +1',
      offhand: { name: 'Buckler', description: 'Escudo pequeno de madeira.' },
      head: 'Máscara do Mistério',
    },
    catalog
  );
  const by = (raw: string) =>
    plan.proposals.find((p) => p.raw.startsWith(raw))!;
  assert.equal(by('Dirk').target, 'hand');
  assert.equal(by('Dirk').source, 'hand');
  assert.equal(by('Buckler').target, 'offhand');
  assert.equal(by('Máscara').target, 'notes');
});

test('duas peças para o mesmo espaço: a segunda vai ao inventário', () => {
  const plan = planLegacySheet(
    { backpack: 'Mão principal: Dirk\nBraço Direito: Rod of Darkness' },
    catalog
  );
  assert.deepEqual(
    plan.proposals.map((p) => p.target),
    ['hand', 'inventory']
  );
});

test('sem catálogo parecido a ficha toda fica nas Anotações', () => {
  const text = 'Orelha de Goblin x2; Veneno Tarantulous';
  const plan = planLegacySheet({ backpack: text }, catalog);
  assert.ok(plan.proposals.every((p) => p.target === 'notes'));
  assert.equal(plan.backpackAfter, 'Orelha de Goblin x2; Veneno Tarantulous');
});

console.log(`\n${passed} testes passaram`);
