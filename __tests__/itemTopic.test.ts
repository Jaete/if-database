/**
 * Testes de regressão do parser de itens (fase 0: sem banco).
 *
 * Rodado via: npm run test:items
 *
 * Roda contra as páginas reais do fórum salvas em __tests__/fixtures/items:
 * contagens por loja, linhas de referência (Killer Bow), formatos de preço, de
 * CA, tiers numéricos, slugs, o alias do t280 e os efeitos de consumíveis.
 */

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { extractPostBodies } from '../services/forumSheet.service';
import {
  assignUniqueSlugs,
  extractMechanics,
  parseArmorClass,
  parseDamage,
  parseDamageForms,
  parseEffectText,
  parseEffectsTopic,
  parseGrip,
  parsePrice,
  parseShopTopic,
  parseTier,
  rankFromRow,
  resolveEffectRefs,
  starAbilitiesOf,
  type IItemDamage,
  type IParsedItem,
} from '../services/itemTopic.service';
import { deriveColumnDefs } from '../lib/itemColumns';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passed++;
  } catch (err) {
    const msg =
      err instanceof assert.AssertionError ? err.message : String(err);
    console.error(`  ✗ ${name}`);
    console.error(`    ${msg}`);
    failed++;
  }
}

function describe(suite: string, fn: () => void) {
  console.log(`\n${suite}`);
  fn();
}

const FIXTURES = path.join(__dirname, 'fixtures', 'items');
const ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const read = (slug: string) =>
  fs.readFileSync(path.join(FIXTURES, `${slug}.html`), 'utf8');

const shop = (id: string, slug: string) =>
  parseShopTopic(read(slug), `${ORIGIN}/${slug}`);

const weapons = shop('t17', 't17-loja-de-armas');
const armors = shop('t18', 't18-loja-de-armaduras');
const goods = shop('t20', 't20-loja-de-itens');
const misc = shop('t24', 't24-lojas-diversas');
const books = shop('t53', 't53-livraria');
const effects = parseEffectsTopic(
  read('t280-refinamento-e-efeitos-de-equipamentos'),
  `${ORIGIN}/t280-refinamento-e-efeitos-de-equipamentos`
);

const find = (items: IParsedItem[], name: string, category?: string) => {
  const item = items.find(
    (i) => i.name === name && (!category || i.category === category)
  );
  assert.ok(item, `item "${name}" não encontrado`);
  return item;
};

// ─── Contagens ─────────────────────────────────────────────────────────────

describe('contagens', () => {
  test('lojas: 155 / 32 / 75 / 102 / 6', () => {
    assert.equal(weapons.items.length, 155);
    assert.equal(armors.items.length, 32);
    assert.equal(goods.items.length, 75);
    assert.equal(misc.items.length, 102);
    assert.equal(books.items.length, 6);
  });

  test('armas: 18 tipos x 8 tiers + tabela de armas de fogo com 11', () => {
    const byCategory = new Map<string, number>();
    for (const c of weapons.categories) byCategory.set(c.name, c.itemCount);
    assert.equal(weapons.categories.length, 19);
    assert.equal(byCategory.get('Armas de fogo antigas e modernas'), 11);
    const eights = [...byCategory.values()].filter((n) => n === 8);
    assert.equal(eights.length, 18);
  });

  test('t280: 282 entradas, 226 nomes únicos, 13 propriedades', () => {
    assert.equal(effects.effects.length, 282);
    const unique = new Set(
      effects.effects.map((e) =>
        e.name
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, ' ')
          .trim()
      )
    );
    assert.equal(unique.size, 226);
    assert.equal(effects.properties.length, 13);
  });

  test('regras de refinamento: +9, +1 por nível, +1m à distância', () => {
    assert.deepEqual(effects.refine, {
      maxLevel: 9,
      bonusPerLevel: 1,
      rangedRangePerLevelM: 1,
    });
  });

  test('os blocos de publicidade ficam de fora', () => {
    const html = read('t18-loja-de-armaduras');
    const raw = (html.match(/class="postbody"/g) ?? []).length;
    const bodies = extractPostBodies(html);
    assert.equal(raw, 6);
    assert.equal(bodies.length, 4);
    assert.ok(bodies.every((b) => !/slmadshb/.test(b)));
  });
});

// ─── Linha de referência ───────────────────────────────────────────────────

describe('Killer Bow', () => {
  const bow = find(weapons.items, 'Killer Bow');

  test('tier, preço e disponibilidade', () => {
    assert.equal(bow.tier, 'S');
    assert.equal(bow.price, 6600);
    assert.equal(bow.availability, 44);
  });

  test('dano d12 + dex + 6', () => {
    assert.equal(bow.damage?.die, 12);
    assert.deepEqual(bow.damage?.abilities, ['dex']);
    assert.equal(bow.damage?.bonus, 6);
  });

  test('alcance extra e efeito ref perseguidora', () => {
    assert.equal(bow.extra.alcanceExtra, '+6m');
    assert.equal(bow.effects.length, 1);
    const [effect] = bow.effects;
    assert.equal(effect.type, 'ref');
    assert.equal(
      effect.type === 'ref' && effect.forumKey,
      'efeitosRanged.perseguidora'
    );
  });

  test('arcos ocupam ambos os slots', () => {
    assert.equal(bow.twoHanded, true);
    const bowCategory = weapons.categories.find((c) => c.name === 'Arcos');
    assert.deepEqual(bowCategory?.properties, [
      'Distância: 45m a 182m',
      'Acuidade',
    ]);
  });
});

// ─── Campos ────────────────────────────────────────────────────────────────

describe('preço', () => {
  test('"6,600" "13.500" "150 Gil" "1100"', () => {
    assert.equal(parsePrice('6,600'), 6600);
    assert.equal(parsePrice('13.500'), 13500);
    assert.equal(parsePrice('150 Gil'), 150);
    assert.equal(parsePrice('1100'), 1100);
    assert.equal(parsePrice('---'), null);
  });

  test('nas lojas', () => {
    assert.equal(find(weapons.items, 'Phantom Scythe').price, 13500);
    assert.equal(find(weapons.items, 'Thorn Bow').price, 1100);
    assert.equal(find(weapons.items, 'Bacamarte').price, 400);
    assert.equal(find(misc.items, 'Kit de Aventureiro').price, 50);
  });
});

describe('tier', () => {
  test('letras ficam, números viram letra (menor = pior)', () => {
    assert.deepEqual(parseTier('S'), { tier: 'S', tierRaw: null });
    const letters = [1, 2, 3, 4, 5, 6, 7, 8].map(
      (n) => parseTier(String(n))?.tier
    );
    assert.deepEqual(letters, ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'S']);
    assert.equal(parseTier('9'), null);
  });

  test('o número original fica em tierRaw', () => {
    const ether = find(goods.items, 'Ether');
    assert.equal(ether.tier, 'D');
    assert.equal(ether.tierRaw, 3);
    const superBall = find(goods.items, 'Super Ball');
    assert.equal(superBall.tier, 'S');
    assert.equal(superBall.tierRaw, 8);
  });
});

describe('dano', () => {
  test('"*" é o maior dos atributos da descrição da categoria', () => {
    const dirk = find(weapons.items, 'Dirk');
    assert.equal(dirk.damage?.abilityMode, 'highest');
    assert.deepEqual(dirk.damage?.abilities, ['str', 'dex']);
    const staff = find(weapons.items, 'Battle Staff');
    assert.deepEqual(staff.damage?.abilities, ['str', 'wis']);
    assert.equal(staff.damage?.bonus, 1);
  });

  test('descrição de Facas', () => {
    assert.deepEqual(
      starAbilitiesOf(
        'usa-se o valor de FOR ou DEX, aquele que for mais alto.'
      ),
      ['str', 'dex']
    );
  });

  test('dano fixo "12 + 3"', () => {
    const d = parseDamage('12 + 3');
    assert.equal(d?.fixed, 12);
    assert.equal(d?.die, null);
    assert.equal(d?.bonus, 3);
    assert.equal(find(weapons.items, 'Hellfire').damage?.bonus, 3);
  });

  test('dano com tipo e crítico', () => {
    const d = parseDamage('d8 perfurante (crítico x4)');
    assert.equal(d?.count, 1);
    assert.equal(d?.die, 8);
    assert.equal(d?.type, 'perfurante');
    assert.equal(d?.critMultiplier, 4);
    const flame = find(weapons.items, 'Lança-Chamas');
    assert.equal(flame.damage?.critMultiplier, 4);
    assert.equal(
      find(weapons.items, 'Mosquete Híbrido').damage?.type,
      'perfurante/contundente'
    );
  });

  test('lixo não lança: devolve null', () => {
    assert.equal(parseDamage('???'), null);
    assert.equal(parseDamage('--'), null);
  });
});

describe('CA', () => {
  test('"+2" escudo', () => {
    assert.deepEqual(
      { ...parseArmorClass('+2'), raw: '' },
      { base: null, addDex: false, dexCap: null, bonus: 2, raw: '' }
    );
    assert.equal(find(armors.items, 'Buckler').armorClass?.bonus, 2);
  });

  test('"16+N"', () => {
    const ac = find(armors.items, 'Plate Mail').armorClass;
    assert.equal(ac?.base, 16);
    assert.equal(ac?.bonus, 2);
    assert.equal(ac?.addDex, false);
  });

  test('"12 + Dex (max 2) + N"', () => {
    const ac = find(armors.items, 'Chain Vest').armorClass;
    assert.equal(ac?.base, 12);
    assert.equal(ac?.addDex, true);
    assert.equal(ac?.dexCap, 2);
    assert.equal(ac?.bonus, 2);
  });

  test('"10 + Dex + N"', () => {
    const ac = find(armors.items, 'Silk Robe').armorClass;
    assert.equal(ac?.base, 10);
    assert.equal(ac?.addDex, true);
    assert.equal(ac?.dexCap, null);
    assert.equal(ac?.bonus, 3);
  });

  test('"14 + Dex (max 2) +5"', () => {
    const ac = find(armors.items, 'Brigadine').armorClass;
    assert.equal(ac?.base, 14);
    assert.equal(ac?.dexCap, 2);
    assert.equal(ac?.bonus, 5);
  });

  test('"16" sem bônus', () => {
    assert.equal(parseArmorClass('16')?.bonus, 0);
    assert.equal(parseArmorClass('abc'), null);
  });
});

// ─── Efeitos ───────────────────────────────────────────────────────────────

describe('efeitos de consumíveis', () => {
  const fx = (text: string) => parseEffectText(text);

  test('"<Elemento> Ataque"', () => {
    assert.deepEqual(fx('Fogo Ataque'), [
      { type: 'element', element: 'fogo', mode: 'attack' },
    ]);
    assert.deepEqual(fx('Água Ataque')[0], {
      type: 'element',
      element: 'agua',
      mode: 'attack',
    });
  });

  test('bônus: "+2 de Dano", "+2 Acerto", "Ignora 2 DEF"', () => {
    assert.deepEqual(fx('+2 de Dano'), [
      { type: 'modifier', target: 'damage', value: 2 },
    ]);
    assert.deepEqual(fx('+2 Acerto'), [
      { type: 'modifier', target: 'attack', value: 2 },
    ]);
    assert.deepEqual(fx('Ignora 2 DEF'), [
      { type: 'modifier', target: 'ignoreDef', value: 2 },
    ]);
  });

  test('condição e "X Toque"', () => {
    assert.deepEqual(fx('Poison'), [
      { type: 'condition', condition: 'poison', mode: 'apply' },
    ]);
    assert.deepEqual(fx('Zombie Toque'), [
      { type: 'condition', condition: 'zombie', mode: 'apply', touch: true },
    ]);
    assert.deepEqual(fx('Terra Toque'), [
      { type: 'element', element: 'terra', mode: 'touch' },
    ]);
  });

  test('"Cancela a Condição de Status X"', () => {
    assert.deepEqual(fx('Cancela a Condição de Status Poison'), [
      { type: 'condition', condition: 'poison', mode: 'cure' },
    ]);
    assert.deepEqual(fx('Cancela as Condições de Status Slow e Stop.'), [
      { type: 'condition', condition: 'slow', mode: 'cure' },
      { type: 'condition', condition: 'stop', mode: 'cure' },
    ]);
  });

  test('"Restaura NdM HP / slot"', () => {
    assert.deepEqual(fx('Restaura 2d3HP'), [
      { type: 'heal', amount: '2d3', resource: 'hp' },
    ]);
    assert.deepEqual(fx('Restaura 1 slot nivel 1'), [
      { type: 'heal', amount: '1', resource: 'spellSlot', slotLevel: 1 },
    ]);
    const ether = fx('Restaura 1 slot nivel 2 ou 2 nivel 1');
    assert.equal(ether.length, 2);
    assert.equal(ether[1].type === 'heal' && ether[1].alternative, true);
  });

  test('o que não casa vira custom', () => {
    assert.deepEqual(fx('Veja notas abaixo'), [
      { type: 'custom', text: 'Veja notas abaixo' },
    ]);
    const shotgun = fx('-25% Dano e Alvo: cone 3m');
    assert.deepEqual(shotgun[0], {
      type: 'modifier',
      target: 'damage',
      value: -25,
      unit: 'percent',
    });
    assert.deepEqual(shotgun[1], { type: 'custom', text: 'Alvo: cone 3m' });
  });

  test('itens reais e notas de asterisco', () => {
    const venom = find(goods.items, 'Venom Darts');
    assert.equal(venom.effects[0].type, 'condition');
    assert.match(venom.notes[0], /Venom causa 2d6/);
    const fast = find(goods.items, 'Fast Ammo');
    assert.match(fast.notes[0], /Iniciativa/);
    assert.ok(
      goods.warnings.some(
        (w) => w.type === 'asterisk-note' && w.item === 'Sleep Arrow'
      )
    );
  });
});

describe('tabela de armas de fogo', () => {
  test('categoria sem título e colunas extras', () => {
    const category = weapons.categories.find(
      (c) => c.name === 'Armas de fogo antigas e modernas'
    );
    assert.ok(category);
    assert.equal(category.itemCount, 11);
    const musket = find(weapons.items, 'Mosquete');
    assert.equal(musket.category, 'Armas de fogo antigas e modernas');
    assert.equal(musket.extra.categoria, 'Rifle (Antigo)');
    assert.equal(musket.extra.alcance, '18m');
    assert.equal(musket.extra.tiros, '1');
    assert.equal(musket.price, 750);
    assert.ok(weapons.warnings.some((w) => w.type === 'untitled-category'));
  });

  test('cada linha é um rank, na ordem da tabela', () => {
    const rows = weapons.items.filter(
      (i) => i.category === 'Armas de fogo antigas e modernas'
    );
    assert.deepEqual(
      rows.map((i) => [i.name, i.tier, i.tierRaw]),
      [
        ['Espingarda de Treinamento', 'F', 1],
        ['Bacamarte', 'E', 2],
        ['Espingarda', 'D', 3],
        ['Espingarda de Caça', 'C', 4],
        ['Espingarda Serrada', 'B', 5],
        ['Espingarda Machina', 'A', 6],
        ['Mosquete', 'S', 7],
        ['Mosquete Dragoon', 'S', 8],
        ['Mosquete Híbrido', 'S', 9],
        ['Fuzil de Batalha', 'S', 10],
        ['Lança-Chamas', 'S', 11],
      ]
    );
  });

  test('rankFromRow: do 8 em diante é S', () => {
    assert.equal(rankFromRow(1).tier, 'F');
    assert.equal(rankFromRow(8).tier, 'S');
    assert.equal(rankFromRow(11).tier, 'S');
    assert.equal(rankFromRow(11).tierRaw, 11);
  });
});

// ─── Slugs e ligação com t280 ──────────────────────────────────────────────

describe('slugs', () => {
  test('colisão entre categorias leva a categoria no fim', () => {
    const rifle = find(weapons.items, 'Valiant', 'Rifles');
    const pistol = find(weapons.items, 'Valiant', 'Pistolas');
    assert.equal(rifle.slug, 'valiant-rifle');
    assert.equal(pistol.slug, 'valiant-pistola');
    assert.ok(weapons.warnings.some((w) => w.type === 'slug-collision'));
  });

  test('duplicado na mesma categoria: aviso e sufixo -2', () => {
    const protections = misc.items.filter(
      (i) => i.name === 'Roupas de Proteção'
    );
    assert.equal(protections.length, 2);
    assert.equal(protections[0].slug, 'roupas-de-protecao');
    assert.equal(protections[1].slug, 'roupas-de-protecao-2');
    assert.ok(
      misc.warnings.some(
        (w) => w.type === 'duplicate-name' && w.item === 'Roupas de Proteção'
      )
    );
  });

  test('slugs únicos entre todas as lojas', () => {
    const all = [
      ...weapons.items,
      ...armors.items,
      ...goods.items,
      ...misc.items,
      ...books.items,
    ];
    assignUniqueSlugs(all);
    assert.equal(new Set(all.map((i) => i.slug)).size, all.length);
  });
});

describe('ligação com o t280', () => {
  const all = [...weapons.items, ...armors.items];
  const warnings = resolveEffectRefs(all, effects.effects);

  test('toda ref de armas e armaduras tem efeito no t280', () => {
    assert.deepEqual(
      warnings.filter((w) => w.type === 'unresolved-effect'),
      []
    );
  });

  test('alias jatoDagua ↔ "Jaete d’Água"', () => {
    const rod = find(weapons.items, 'Water Rod');
    const [ref] = rod.effects;
    assert.equal(ref.type === 'ref' && ref.forumKey, 'efeitosRanged.jatoDagua');
    assert.equal(
      ref.type === 'ref' && ref.effectId,
      'efeitosRanged.jaeteDAgua'
    );
    assert.ok(warnings.some((w) => w.type === 'effect-alias'));
  });

  test('o grupo da chave decide o escopo, não o tipo da arma', () => {
    const marduk = find(weapons.items, 'Marduk');
    const ref = marduk.effects[0];
    assert.equal(ref.type === 'ref' && ref.scope, 'efeitosRanged');
    const shield = find(armors.items, 'Mythril Shield').effects[0];
    assert.equal(shield.type === 'ref' && shield.scope, 'efeitosEscudos');
    const armor = find(armors.items, 'Mythril Armor').effects[0];
    assert.equal(armor.type === 'ref' && armor.scope, 'efeitosEscudos');
    const kheten = find(weapons.items, 'Celestial Greaves').effects[0];
    assert.equal(kheten.type === 'ref' && kheten.scope, 'efeitosMelee');
  });

  test('mecânicas seguras do t280', () => {
    const flaming = effects.effects.find(
      (e) => e.scope === 'efeitosRanged' && e.name === 'Flamejante'
    );
    assert.deepEqual(flaming?.mechanics, [
      { type: 'damage', dice: '1d6', element: 'fogo' },
    ]);
    const blast = effects.effects.find(
      (e) => e.scope === 'efeitosRanged' && e.name === 'Explosão Flamejante'
    );
    assert.deepEqual(blast?.mechanics[1], {
      type: 'damage',
      dice: '1d10',
      element: 'fogo',
      when: 'crit',
    });
    const melee = effects.effects.find(
      (e) => e.scope === 'efeitosMelee' && e.name === 'Explosão Elétrica'
    );
    assert.deepEqual(melee?.mechanics, [
      { type: 'damage', dice: '1d6', element: 'eletricidade' },
      { type: 'damage', dice: '1d10', element: 'eletricidade', when: 'crit' },
    ]);
    const dominant = effects.effects.find((e) => e.name === 'Dominadora');
    assert.deepEqual(dominant?.mechanics, []);
  });

  test('gatilho de crítico depois do dado, na mesma frase', () => {
    assert.deepEqual(
      extractMechanics(
        'A arma causa +1d6 de dano de gelo normalmente e +1d10 de dano de gelo em acertos críticos.'
      ),
      [
        { type: 'damage', dice: '1d6', element: 'gelo' },
        { type: 'damage', dice: '1d10', element: 'gelo', when: 'crit' },
      ]
    );
  });

  test('gatilho de crítico distante ou após ";" não marca o dano', () => {
    assert.deepEqual(
      extractMechanics(
        '+1d6 de dano de fogo ao atacar; dano em acertos críticos dobra'
      ),
      [{ type: 'damage', dice: '1d6', element: 'fogo' }]
    );
  });

  test('"Sagrada" repetida na mesma seção é avisada', () => {
    assert.ok(
      effects.warnings.some(
        (w) => w.type === 'duplicate-effect' && w.item === 'Sagrada'
      )
    );
  });
});

describe('irregularidades das lojas', () => {
  const types = (r: { warnings: { type: string; item?: string }[] }) =>
    r.warnings.map((w) => `${w.type}:${w.item ?? ''}`);

  test('Bone Axe 2d12, Hellfire e Bastões', () => {
    const w = types(weapons);
    assert.ok(w.includes('die-anomaly:Bone Axe'));
    assert.ok(w.includes('price-anomaly:Hellfire'));
    assert.ok(weapons.warnings.some((x) => x.type === 'hands-conflict'));
  });

  test('Rapieras e Caneleiras sem +N; Caneleiras ficam no catálogo', () => {
    const missing = weapons.warnings
      .filter((w) => w.type === 'missing-bonus')
      .map((w) => w.category);
    assert.deepEqual(missing.sort(), ['Caneleiras', 'Rapieras']);
    const greaves = weapons.categories.find((c) => c.name === 'Caneleiras');
    assert.equal(greaves?.ignored, false);
  });

  test('instrumentos "[x]"', () => {
    assert.ok(weapons.warnings.some((w) => w.type === 'placeholder-name'));
  });
});

describe('livraria', () => {
  test('6 grimórios com preço e magias', () => {
    assert.equal(books.items.length, 6);
    for (const book of books.items) {
      assert.equal(book.price, 500);
      assert.ok((book.contents?.length ?? 0) >= 10, book.name);
    }
  });

  test('custo de mana cru e círculo nulo', () => {
    const [first] = books.items;
    const rope = first.contents?.[0];
    assert.equal(rope?.name, 'Corda Mágica');
    assert.equal(rope?.manaCost, 5);
    assert.equal(rope?.circle, null);
  });

  test('formatos sem <table> são lidos e avisados', () => {
    const spirit = find(books.items, 'Grimório do Espiritualista Iniciante');
    assert.equal(spirit.contents?.[0].name, 'Oráculo de Almas');
    assert.equal(spirit.contents?.[0].manaCost, 8);
    const summoner = find(books.items, 'Grimório do Invocador Iniciante');
    assert.equal(summoner.contents?.[0].extra?.dano, '2d6 de dano espectral');
    assert.equal(
      books.warnings.filter((w) => w.type === 'grimoire-format').length,
      2
    );
  });
});

// ─── Formato novo do fórum (v2): t17 reescrito e t18 em obras ───────────────

const readV2 = (slug: string) =>
  fs.readFileSync(path.join(FIXTURES, 'v2', `${slug}.html`), 'utf8');
const weaponsV2 = parseShopTopic(
  readV2('t17-loja-de-armas'),
  `${ORIGIN}/t17-loja-de-armas`
);
const armorsV2 = parseShopTopic(
  readV2('t18-loja-de-armaduras'),
  `${ORIGIN}/t18-loja-de-armaduras`
);
const countOf = (result: { warnings: { type: string }[] }, type: string) =>
  result.warnings.filter((w) => w.type === type).length;

describe('regressão do legado (as 5 lojas antigas)', () => {
  // Hash do resultado de parseShopTopic nas 5 fixtures antigas (categorias,
  // itens sem os campos novos, avisos e colunas derivadas), calculado com o
  // código de HEAD antes da fase 0. Se mudar de propósito, recalcule com o
  // projeto de scripts/ do planner e registre o porquê.
  const projection = (result: ReturnType<typeof parseShopTopic>) => ({
    categories: result.categories,
    items: result.items.map((item) => {
      const copy: Partial<IParsedItem> = { ...item };
      delete copy.cells;
      delete copy.images;
      delete copy.properties;
      return copy;
    }),
    warnings: result.warnings,
    defs: result.categories.map((c) => deriveColumnDefs(c.headers)),
  });
  const sha = (value: unknown) =>
    crypto.createHash('sha1').update(JSON.stringify(value)).digest('hex');
  // Lê de novo: os testes acima mudam os itens já lidos (efeitos ligados).
  const fresh = (slug: string) =>
    parseShopTopic(read(slug), `${ORIGIN}/${slug}`);
  const expected: [string, ReturnType<typeof parseShopTopic>, string][] = [
    [
      't17',
      fresh('t17-loja-de-armas'),
      '1febc03fe4ba4dba72cce93a81608afabd6d5ead',
    ],
    [
      't18',
      fresh('t18-loja-de-armaduras'),
      'c80f7d7c5edbf4ac84a845782add94606a869ca0',
    ],
    [
      't20',
      fresh('t20-loja-de-itens'),
      '94b1316e895c7eada19e00d65a8a78821de54b56',
    ],
    [
      't24',
      fresh('t24-lojas-diversas'),
      '1f4316ba1615696388bd012ba06dc3d954de7cd0',
    ],
    ['t53', fresh('t53-livraria'), '3d50ff9c494f039d175bb18158cc8d2924a9c757'],
  ];
  for (const [id, result, hash] of expected) {
    test(`${id}: resultado idêntico ao de antes`, () => {
      assert.equal(sha(projection(result)), hash);
    });
  }

  test('nenhum item legado tem a chave twoHandDamage', () => {
    for (const [, result] of expected) {
      for (const item of result.items) {
        assert.ok(!('twoHandDamage' in item), item.name);
      }
    }
  });

  test('o legado não ganha avisos novos nem imagem de linha', () => {
    for (const [, result] of expected) {
      for (const type of ['table-empty', 'row-no-name', 'damage-two-forms']) {
        assert.equal(countOf(result, type), 0, type);
      }
      for (const item of result.items) {
        assert.equal(item.images?.length ?? 0, 0, item.name);
      }
    }
  });
});

describe('t17 novo: 15 categorias, 149 itens', () => {
  const byCategory = weaponsV2.categories.map((c) => c.itemCount);

  test('contagens por categoria', () => {
    assert.equal(weaponsV2.categories.length, 15);
    assert.equal(weaponsV2.items.length, 149);
    assert.deepEqual(
      byCategory,
      [9, 12, 9, 9, 12, 11, 7, 7, 14, 9, 11, 12, 8, 5, 14]
    );
  });

  test('nenhuma linha pulada, tabela vazia ou linha sem nome', () => {
    for (const type of ['row-skipped', 'table-empty', 'row-no-name']) {
      assert.equal(countOf(weaponsV2, type), 0, type);
    }
    assert.equal(countOf(weaponsV2, 'unparsed-damage'), 0);
    assert.equal(countOf(weaponsV2, 'unparsed-price'), 0);
    assert.equal(countOf(weaponsV2, 'unknown-tier'), 0);
  });

  test('nome e slug sem o "01.", descrição sem o subtítulo do Mercado', () => {
    const first = weaponsV2.categories[0];
    assert.equal(first.name, 'Adagas e Facas');
    assert.equal(first.slug, 'adagas-e-facas');
    assert.equal(weaponsV2.categories[13].name, 'Munições');
    for (const c of weaponsV2.categories) {
      assert.ok(!/^\d+\./.test(c.name), c.name);
      assert.ok(!/Mercado/.test(c.description), c.name);
      assert.ok(c.description.length > 20, c.name);
    }
  });

  test('"Informações adicionais" não vira nota; as notas são de cada post', () => {
    for (const c of weaponsV2.categories) {
      assert.ok(
        !c.notes.some((n) => /^informa[cç][õo]es adicionais$/i.test(n)),
        c.name
      );
      assert.ok(c.notes.length >= 3, c.name);
    }
    assert.ok(weaponsV2.categories[0].notes[0].startsWith('Os valores'));
    assert.ok(weaponsV2.categories[5].notes[0].startsWith('Os preços e pesos'));
  });

  test('a imagem da linha é lida em todas as linhas (e não é o banner)', () => {
    for (const item of weaponsV2.items) {
      assert.equal(item.images?.length, 1, item.name);
      assert.equal(item.imageUrl, item.images?.[0], item.name);
    }
    const dagger = find(weaponsV2.items, 'Adaga de Ferro');
    assert.equal(dagger.imageUrl, 'https://2img.net/i.imgur.com/V54z4q9.png');
    assert.notEqual(dagger.imageUrl, weaponsV2.categories[0].banner);
    assert.equal(dagger.cells?.[1], 'Adaga de Ferro');
    assert.equal(dagger.cells?.length, 10);
  });

  test('campos: rank, preço, dano, alcance; palavras ficam na coluna própria', () => {
    const dagger = find(weaponsV2.items, 'Adaga de Aço');
    assert.equal(dagger.tier, 'E');
    assert.equal(dagger.price, 125);
    assert.equal(dagger.damage?.die, 4);
    assert.equal(dagger.damage?.bonus, 1);
    assert.equal(dagger.damage?.type, 'Perfurante');
    assert.equal(dagger.range, '1m | 6/18m');
    assert.equal(dagger.availability, null);
    assert.deepEqual(dagger.extra, {
      categoria: 'Simples',
      durabilidadeEPeso: '12 | 500gr',
      disponibilidade: 'Convencional',
    });
    assert.deepEqual(dagger.properties, ['Leve', 'Acuidade', 'Arremesso']);
    assert.equal(dagger.twoHanded, false);
  });

  test('Versátil + dano com barra: "Versátil (1d10)" e mão dupla', () => {
    const sword = find(weaponsV2.items, 'Espada Longa de Ferro');
    assert.equal(sword.damage?.die, 8);
    assert.equal(sword.damage?.raw, '1D8/1D10 Cortante');
    assert.deepEqual(sword.properties, ['Versátil (1d10)']);
    assert.equal(sword.twoHanded, false);
    const bonus = find(weaponsV2.items, 'Espada Longa de Hagane');
    assert.deepEqual(bonus.properties, ['Versátil (1d10)']);
    assert.equal(bonus.damage?.bonus, 2);
  });

  test('armas com modos: weaponModes gerados, sem damage-two-forms', () => {
    // Chakram: slash + Especial → 'choice' corpo a corpo / arremesso
    const chakram = find(weaponsV2.items, 'Chakram de Ferro');
    assert.equal(chakram.damage?.die, 4);
    assert.equal(chakram.damage?.raw, '1D4/1D6 Cortante');
    assert.ok(
      Array.isArray(chakram.weaponModes),
      'Chakram deve ter weaponModes'
    );
    assert.equal(chakram.weaponModesKind, 'choice');
    assert.equal(chakram.weaponModes?.[0].key, 'melee');
    assert.equal(chakram.weaponModes?.[1].key, 'thrown');

    // Bumerangue: slash + Especial + nome → 'sequence' ida / volta
    const bumerangue = find(weaponsV2.items, 'Bumerangue');
    assert.ok(
      Array.isArray(bumerangue.weaponModes),
      'Bumerangue deve ter weaponModes'
    );
    assert.equal(bumerangue.weaponModesKind, 'sequence');
    assert.equal(bumerangue.weaponModes?.[0].key, 'out');
    assert.equal(bumerangue.weaponModes?.[1].key, 'back');

    // Gunblade: or + Híbrida → 'choice' lâmina / tiro
    const gun = find(weaponsV2.items, 'Gunblade Convencional');
    assert.equal(gun.damage?.die, 10);
    assert.equal(gun.damage?.bonus, 2);
    assert.equal(gun.damage?.raw, '1D10+2 Cortante ou 8 Perfurante');
    assert.ok(Array.isArray(gun.weaponModes), 'Gunblade deve ter weaponModes');
    assert.equal(gun.weaponModesKind, 'choice');
    assert.equal(gun.weaponModes?.[0].key, 'blade');
    assert.equal(gun.weaponModes?.[1].key, 'shot');
    assert.equal(gun.weaponModes?.[1].ranged, true);

    // Nenhuma das três deve ter aviso damage-two-forms
    assert.equal(countOf(weaponsV2, 'damage-two-forms'), 0);

    // Versátil não ganha modos
    assert.equal(
      find(weaponsV2.items, 'Espada Longa de Ferro').weaponModes,
      undefined
    );
    assert.equal(
      find(weaponsV2.items, 'Espada Longa de Aço').weaponModes,
      undefined
    );

    // twoHandDamage não é gerada para armas com modos
    for (const n of [
      'Chakram de Ferro',
      'Bumerangue',
      'Gunblade Convencional',
    ]) {
      assert.equal(find(weaponsV2.items, n).twoHandDamage, undefined);
    }
    // Items do legado (pre-v2) não ganham weaponModes
    for (const item of weapons.items) {
      assert.equal(item.weaponModes, undefined, item.name);
    }
  });

  test('toda twoHandDamage gravada tem dado numérico (o parser não gera dano fixo)', () => {
    for (const item of weaponsV2.items) {
      if (!item.twoHandDamage) continue;
      assert.equal(typeof item.twoHandDamage.die, 'number', item.name);
      assert.equal(typeof item.twoHandDamage.count, 'number', item.name);
      assert.equal(typeof item.twoHandDamage.bonus, 'number', item.name);
    }
  });

  test('Versátil grava a 2ª forma em twoHandDamage', () => {
    const steel = find(weaponsV2.items, 'Espada Longa de Aço');
    assert.equal(steel.damage?.bonus, 1);
    assert.equal(steel.twoHandDamage?.count, 1);
    assert.equal(steel.twoHandDamage?.die, 10);
    assert.equal(steel.twoHandDamage?.bonus, 0);
    assert.equal(steel.twoHandDamage?.type, 'Cortante');
    assert.equal(
      find(weaponsV2.items, 'Espada Longa de Ferro').twoHandDamage?.bonus,
      0
    );
    assert.equal(
      find(weaponsV2.items, 'Machado de Batalha de Aço').twoHandDamage?.bonus,
      1
    );
    const staff = find(weaponsV2.items, 'Bastão de Combate de Elm');
    assert.equal(staff.twoHandDamage?.count, 2);
    assert.equal(staff.twoHandDamage?.die, 5);
    assert.equal(staff.twoHandDamage?.bonus, 2);
  });

  test('dano fixo das armas de fogo', () => {
    const fire = weaponsV2.items.filter((i) => i.category === 'Armas de Fogo');
    assert.equal(fire.length, 12);
    assert.ok(fire.every((i) => i.damage && i.damage.die === null));
    assert.ok(fire.every((i) => i.damage?.type === 'Perfurante'));
  });

  test('pares: mãos, pernas e pés', () => {
    const fist = find(
      weaponsV2.items,
      'Manoplas de Ferro',
      'Armas de Pugilismo'
    );
    assert.equal(fist.twoHanded, true);
    assert.deepEqual(fist.slots, ['hand', 'offhand']);
    assert.deepEqual(fist.properties, ['Corporal']);
    const legs = weaponsV2.items.filter((i) => i.slots?.[0] === 'legs');
    const feet = weaponsV2.items.filter((i) => i.slots?.[0] === 'feet');
    assert.equal(legs.length, 1);
    assert.equal(feet.length, 1);
  });

  test('munições: tipo ammo, pacote de 20', () => {
    const ammo = weaponsV2.items.filter((i) => i.category === 'Munições');
    assert.equal(ammo.length, 5);
    assert.ok(ammo.every((i) => i.kind === 'ammo'));
    assert.ok(ammo.every((i) => i.damage === null));
    assert.deepEqual(
      ammo.map((i) => i.packSize),
      [20, 20, 20, 20, 10]
    );
    assert.equal(ammo[0].extra.pesoDoPacote, '600 g');
    assert.equal(ammo[0].extra.compatibilidade, 'Arcos');
    assert.equal(weaponsV2.categories[13].kind, 'ammo');
    assert.ok(
      weaponsV2.categories.filter((c) => c.kind === 'weapon').length === 14
    );
  });

  test('as checagens de progressão por tier ficam no legado', () => {
    for (const type of ['tier-count', 'price-anomaly', 'die-anomaly']) {
      assert.equal(countOf(weaponsV2, type), 0, type);
    }
  });
});

describe('t18 novo: CA com DES, imagem e espaços', () => {
  test('6 categorias, itens e imagem', () => {
    assert.deepEqual(
      armorsV2.categories.map((c) => [c.name, c.itemCount]),
      [
        ['Armaduras Leves', 9],
        ['Armaduras Médias', 9],
        ['Elmos e Proteções de Cabeça', 9],
        ['Luvas e Manoplas Defensivas', 9],
        ['Calças, Grevas e Proteções de Pernas', 9],
        ['Botas e Calçados', 9],
      ]
    );
    for (const item of armorsV2.items) {
      // "LINK_BOT01" é um espaço reservado do autor (não é endereço): sem imagem.
      const placeholder = item.name === 'Sapatos de Couro';
      assert.equal(item.images?.length, placeholder ? 0 : 1, item.name);
    }
    assert.equal(countOf(armorsV2, 'row-skipped'), 0);
  });

  test('CA "11 + DES" e "13 + DES (2)"; FOR e Peso ficam como colunas', () => {
    const light = find(armorsV2.items, 'Gibão Acolchoado');
    assert.equal(light.armorClass?.base, 11);
    assert.equal(light.armorClass?.addDex, true);
    assert.equal(light.armorClass?.dexCap, null);
    assert.equal(light.price, 100);
    const medium = find(armorsV2.items, 'Colete de Malha');
    assert.equal(medium.armorClass?.base, 13);
    assert.equal(medium.armorClass?.dexCap, 2);
    assert.equal(medium.extra.for, '10');
    assert.equal(medium.extra.peso, '8 kg');
    assert.equal(countOf(armorsV2, 'unparsed-ac'), 0);
  });

  test('elmos ocupam o espaço da cabeça', () => {
    const helms = armorsV2.categories[2];
    assert.equal(helms.kind, 'armor');
    assert.deepEqual(helms.slots, ['head']);
    for (const item of armorsV2.items.filter(
      (i) => i.category === helms.name
    )) {
      assert.deepEqual(item.slots, ['head']);
    }
    assert.equal(armorsV2.categories[0].slots, undefined);
  });

  test('calças/grevas = pernas, botas e calçados = pés, luvas ficam de fora', () => {
    const [, , , gloves, legs, boots] = armorsV2.categories;
    assert.deepEqual(legs.slots, ['legs']);
    // "Botas e Calçados" contém "calca" no radical: não pode virar pernas.
    assert.deepEqual(boots.slots, ['feet']);
    assert.equal(gloves.slots, undefined);
    assert.equal(gloves.ignored, true);
    for (const item of armorsV2.items) {
      if (item.category === legs.name) assert.deepEqual(item.slots, ['legs']);
      if (item.category === boots.name) assert.deepEqual(item.slots, ['feet']);
    }
    const ignored = armorsV2.warnings.filter(
      (w) => w.type === 'ignored-category'
    );
    assert.equal(ignored.length, 1);
    assert.equal(ignored[0].category, gloves.name);
    // Item sem imagem própria cai no banner da categoria.
    const placeholder = find(armorsV2.items, 'Sapatos de Couro');
    assert.equal(placeholder.imageUrl, boots.banner);
  });
});

// ─── Imagens hostis, desempenho e legado sem avisos novos ───────────────────

const miniTopic = (table: string, topic = 't17-loja-de-armas') =>
  parseShopTopic(
    `<html><body><div class="postbody"><div class="content clearfix"><div><div align="center"><span style="font-size: 24px; line-height: normal"><strong>Teste</strong></span><br /><span style="font-size: 14px; line-height: normal"><i>Loja</i></span><br /><br /><img src="https://2img.net/b.png" alt="x" /></div><br /><hr /><br /><br />Texto da categoria.<br /><br /><table border="1">${table}</table></div></div></div></body></html>`,
    `${ORIGIN}/${topic}`
  );
const v2Row = (img: string, name = 'Adaga') =>
  `<tr><td>${img}</td><td>${name}</td><td>10 Gil</td></tr>`;
const v2Table = (...rows: string[]) =>
  `<tr><td>Imagem</td><td>Nome</td><td>Preço</td></tr>${rows.join('')}`;

describe('imagem da linha: só http(s)', () => {
  const imageOfCell = (cell: string) => {
    const result = miniTopic(v2Table(v2Row(cell)));
    assert.equal(result.items.length, 1);
    return result.items[0];
  };
  const banner = 'https://2img.net/b.png';

  test('https:// e http:// passam; // ganha https:', () => {
    assert.equal(
      imageOfCell('<img src="https://cdn.x/a.png" />').images?.[0],
      'https://cdn.x/a.png'
    );
    assert.equal(
      imageOfCell('<img src="HTTP://cdn.x/a.png" />').images?.[0],
      'HTTP://cdn.x/a.png'
    );
    assert.equal(
      imageOfCell('<img src="//cdn.x/a.png" />').images?.[0],
      'https://cdn.x/a.png'
    );
  });

  test("aspas simples e espaços ao redor do '='", () => {
    assert.equal(
      imageOfCell("<img alt='a' src='https://cdn.x/s.png' />").images?.[0],
      'https://cdn.x/s.png'
    );
    assert.equal(
      imageOfCell('<img src = "https://cdn.x/e.png" />').images?.[0],
      'https://cdn.x/e.png'
    );
  });

  test('javascript:, data:, caminho relativo e vazio são descartados', () => {
    for (const src of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:image/svg+xml;base64,PHN2Zz4=',
      '/img/a.png',
      'img/a.png',
      'LINK_X01',
      'ftp://cdn.x/a.png',
      '///a.png',
      '',
    ]) {
      for (const quote of ['"', "'"]) {
        const item = imageOfCell(`<img src=${quote}${src}${quote} />`);
        assert.deepEqual(item.images, [], src);
        // Sem imagem própria, vale o banner da categoria.
        assert.equal(item.imageUrl, banner, src);
      }
    }
  });

  test('entidades HTML no src são decodificadas antes de validar', () => {
    assert.equal(
      imageOfCell('<img src="https://cdn.x/a.png?w=1&amp;h=2" />').images?.[0],
      'https://cdn.x/a.png?w=1&h=2'
    );
    for (const src of [
      '&#106;avascript:alert(1)',
      'java&#x73;cript:alert(1)',
      '&#x6a;avascript:alert(1)',
      '&amp;#106;avascript:alert(1)',
      'https://cdn.x/a.png&quot; onerror=&quot;x',
      'https://cdn.x/a&#10;.png',
      'https://cdn.x/a&lt;b.png',
    ]) {
      const item = imageOfCell(`<img src="${src}" />`);
      assert.deepEqual(item.images, [], src);
    }
  });

  test('src sem aspas não é lido', () => {
    assert.deepEqual(imageOfCell('<img src=https://cdn.x/a.png />').images, []);
  });
});

describe('desempenho do <img> na célula', () => {
  test('20000 "<img " numa célula leem em menos de 100 ms', () => {
    const cell = '<img '.repeat(20000);
    const started = performance.now();
    const result = miniTopic(v2Table(v2Row(cell)));
    const ms = performance.now() - started;
    assert.equal(result.items.length, 1);
    assert.ok(ms < 100, `${ms.toFixed(0)} ms`);
  });

  test('20000 "<img x=\\"a\\" " (célula e texto solto) leem em menos de 500 ms', () => {
    const junk = '<img x="a" '.repeat(20000);
    const page = (inner: string) =>
      parseShopTopic(
        `<html><body><div class="postbody"><div class="content clearfix"><div><div align="center"><strong>T</strong><br /><img src="https://2img.net/b.png" alt="x" /></div><br /><hr /><br /><br />${inner}</div></div></div></body></html>`,
        `${ORIGIN}/t17-loja-de-armas`
      );
    const table = '<table border="1">' + v2Table(v2Row('')) + '</table>';
    for (const html of [
      `Texto ${junk}<br />${table}`,
      `${table}<br />OBS: ${junk}`,
    ]) {
      const started = performance.now();
      const result = page(html);
      const ms = performance.now() - started;
      assert.equal(result.items.length, 1);
      assert.ok(ms < 500, `${ms.toFixed(0)} ms`);
    }
    const started = performance.now();
    miniTopic(v2Table(v2Row(junk)));
    assert.ok(performance.now() - started < 500);
  });
});

describe('legado: linha sem nome continua pulada em silêncio', () => {
  // Tabela sem coluna de imagem: nome sempre na coluna 0, sem aviso novo.
  const legacy = miniTopic(
    '<tr><td>Tipo</td><td>Custo</td></tr>' +
      '<tr><td>Adaga</td><td>10 Gil</td></tr>' +
      '<tr><td></td><td>20 Gil</td></tr>' +
      '<tr><td>Lança</td><td>30 Gil</td></tr>'
  );
  test('a linha com dado e nome vazio some sem aviso', () => {
    assert.deepEqual(
      legacy.items.map((i) => i.name),
      ['Adaga', 'Lança']
    );
    assert.equal(countOf(legacy, 'row-no-name'), 0);
    assert.deepEqual(legacy.warnings, []);
  });

  test('no formato novo o mesmo caso avisa', () => {
    const v2 = miniTopic(
      v2Table(v2Row('', 'Adaga'), v2Row('', ''), v2Row('', 'Lança'))
    );
    assert.deepEqual(
      v2.items.map((i) => i.name),
      ['Adaga', 'Lança']
    );
    assert.equal(countOf(v2, 'row-no-name'), 1);
  });

  test('legado: o nome é a coluna 0 mesmo que outra se chame "Nome"', () => {
    const odd = miniTopic(
      '<tr><td>Categoria</td><td>Nome</td><td>Custo</td></tr>' +
        '<tr><td>Simples</td><td>Adaga</td><td>10 Gil</td></tr>'
    );
    assert.equal(odd.items[0].name, 'Simples');
  });
});

describe('dano: os formatos do t17 novo e o legado', () => {
  const cases: [string, Partial<IItemDamage> | null, string | null][] = [
    [
      '1D4 Perfurante',
      { count: 1, die: 4, bonus: 0, type: 'Perfurante' },
      null,
    ],
    ['1D4+1 Perfurante', { die: 4, bonus: 1, type: 'Perfurante' }, null],
    ['1D10+6 Perfurante', { die: 10, bonus: 6, type: 'Perfurante' }, null],
    ['2D6 Cortante', { count: 2, die: 6, bonus: 0, type: 'Cortante' }, null],
    ['8 Perfurante', { die: null, fixed: 8, type: 'Perfurante' }, null],
    ['1D8/1D10 Cortante', { die: 8, bonus: 0, type: 'Cortante' }, '1d10'],
    ['1D8+1/1D10 Cortante', { die: 8, bonus: 1 }, '1d10'],
    ['1D8+2/1D10+1 Cortante', { die: 8, bonus: 2 }, '1d10'],
    ['1D5/2D5 Contundente', { count: 1, die: 5 }, '2d5'],
    ['1D4/1D6 Cortante', { die: 4, bonus: 0 }, '1d6'],
    ['1D6/1D4 Contundente', { die: 6, bonus: 0 }, '1d4'],
    ['1D4+3/1D6+3 Cortante', { die: 4, bonus: 3 }, '1d6'],
    ['1D10+2 Cortante ou 8 Perfurante', { die: 10, bonus: 2 }, '8'],
    ['1D10 Cortante ou 8 Perfurante', { die: 10, bonus: 0 }, '8'],
  ];
  for (const [raw, want, alt] of cases) {
    test(`"${raw}"`, () => {
      const forms = parseDamageForms(raw);
      assert.ok(forms.primary, 'primeira forma');
      assert.equal(forms.primary.raw, raw);
      for (const [key, value] of Object.entries(want ?? {})) {
        assert.deepEqual(
          (forms.primary as unknown as Record<string, unknown>)[key],
          value,
          key
        );
      }
      if (alt === null) assert.equal(forms.alternative, null);
      else {
        assert.ok(forms.alternative, 'segunda forma');
        const second = forms.alternative;
        assert.equal(
          second.die ? `${second.count}d${second.die}` : String(second.fixed),
          alt
        );
      }
      assert.deepEqual(parseDamage(raw), forms.primary);
    });
  }

  test('legado: mesma leitura de sempre, e o que falhava continua falhando', () => {
    const legacy = parseDamage('1d6+DES');
    assert.equal(legacy?.abilities[0], 'dex');
    assert.equal(parseDamage('1d6 Perfurante')?.type, 'Perfurante');
    assert.equal(parseDamage('2d6 + 1d4 fogo'), null);
    assert.equal(parseDamage('—'), null);
    assert.equal(parseDamage('muito dano'), null);
  });
});

describe('CA: os formatos novos e o legado', () => {
  test('11 + DES, 13 + DES (2), 16', () => {
    const a = parseArmorClass('11 + DES');
    assert.deepEqual(
      [a?.base, a?.addDex, a?.dexCap, a?.bonus],
      [11, true, null, 0]
    );
    const b = parseArmorClass('13 + DES (2)');
    assert.deepEqual([b?.base, b?.addDex, b?.dexCap], [13, true, 2]);
    assert.equal(b?.raw, '13 + DES (2)');
    const c = parseArmorClass('16');
    assert.deepEqual([c?.base, c?.addDex, c?.dexCap], [16, false, null]);
  });

  test('legado: "12 + Dex (máx. 2)" e "+2" seguem iguais', () => {
    assert.deepEqual(
      parseArmorClass('12 + Dex (máx. 2)'),
      parseArmorClass('12 + Dex (máx. 2)')
    );
    assert.equal(parseArmorClass('12 + Dex (máx. 2)')?.dexCap, 2);
    assert.equal(parseArmorClass('+2')?.bonus, 2);
    assert.equal(parseArmorClass('—'), null);
    assert.equal(parseArmorClass('11 + FOR'), null);
  });
});

describe('empunhadura e propriedades (parseGrip)', () => {
  const grips = [
    ...new Set(
      weaponsV2.items
        .filter((i) => i.kind === 'weapon')
        .map((i) => i.cells?.[5])
        .filter((t): t is string => !!t)
    ),
  ];

  test('os 32 textos distintos do t17 são lidos sem sobra', () => {
    assert.equal(grips.length, 32);
    for (const text of grips) {
      const grip = parseGrip(text);
      const words = text.split(',').map((w) => w.trim());
      // "Uma mão" não vira propriedade; o resto é propriedade, mão ou espaço.
      const consumed =
        grip.properties.length +
        words.filter((w) =>
          /^(uma m[ãa]o|duas m[ãa]os|uma ou duas m[ãa]os|m[ãa]os \(par\)|pernas \(par\)|p[ée]s \(par\))$/i.test(
            w
          )
        ).length;
      assert.ok(consumed >= words.length, text);
      assert.ok(
        grip.properties.every((p) => p.trim() === p && p),
        text
      );
    }
  });

  test('casos', () => {
    assert.deepEqual(parseGrip('Uma mão, Leve, Acuidade'), {
      properties: ['Leve', 'Acuidade'],
      twoHanded: false,
      versatile: false,
    });
    assert.deepEqual(parseGrip('Duas mãos, Pesada, Alcance'), {
      properties: ['Pesada', 'Alcance'],
      twoHanded: true,
      versatile: false,
    });
    assert.deepEqual(parseGrip('Uma ou duas mãos, Versátil'), {
      properties: ['Versátil'],
      twoHanded: false,
      versatile: true,
    });
    assert.deepEqual(parseGrip('Mãos (par), Corporal'), {
      properties: ['Corporal'],
      twoHanded: true,
      slots: ['hand', 'offhand'],
      versatile: false,
    });
    assert.deepEqual(parseGrip('Pernas (par), Corporal').slots, ['legs']);
    assert.deepEqual(parseGrip('Pés (par), Corporal').slots, ['feet']);
    assert.deepEqual(
      parseGrip(
        'Duas mãos, Híbrida, Munição, Recarga Convencional, Capacidade 1'
      ).properties,
      ['Híbrida', 'Munição', 'Recarga Convencional', 'Capacidade 1']
    );
    assert.deepEqual(parseGrip('—').properties, []);
  });
});

describe('título e rodapé do formato novo', () => {
  test('nome sem número, tolerante a aspas no subtítulo', () => {
    const last = weaponsV2.categories[14];
    assert.equal(last.name, 'Foices e Sickles');
    assert.ok(!last.description.includes('Loja de Armas'));
  });
});

// ─── Resultado final ─────────────────────────────────────────────────────

console.log(`\n${'─'.repeat(50)}`);
console.log(`Resultado: ${passed} passou, ${failed} falhou`);
if (failed > 0) {
  process.exit(1);
}
