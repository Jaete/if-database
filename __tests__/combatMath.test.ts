/**
 * Conta de combate (CA e linha da arma): `npm run test:combat`. Sem banco.
 */
import assert from 'node:assert/strict';
import { classAcRules } from '../lib/armorClassRules';
import {
  computeArmorClass,
  computeUnarmedLine,
  computeWeaponLine,
  isOffhandEmpty,
  isProficientWith,
  resolveGrip,
  sanitizeWeaponOverrides,
  sanitizeAcAdjustments,
  sanitizeAcOverride,
  type AbilityMods,
} from '../lib/combatMath';
import { rangeWithRefine, validTwoHand } from '../lib/itemFormat';
import {
  EquipmentError,
  type IItemSnapshot,
  type ISlotCopy,
} from '../lib/sheetItems';
import type {
  IItemArmorClass,
  IItemDamage,
  ItemEffect,
} from '../services/itemTopic.service';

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

const snap = (over: Partial<IItemSnapshot> = {}): IItemSnapshot => ({
  name: 'Item',
  slug: 'item',
  kind: 'gear',
  categoryKey: 't17:k',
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

const copy = (snapshot: IItemSnapshot, refine = 0): ISlotCopy => ({
  itemId: '0'.repeat(24),
  snapshot,
  refine,
});

// ── Armaduras (dados reais do catálogo) ────────────────────
const armor = (
  name: string,
  cat: string,
  a: Partial<IItemArmorClass>
): IItemSnapshot =>
  snap({
    name,
    kind: 'armor',
    categoryName: cat,
    slots: ['torso'],
    enhancementBonus: a.bonus ? a.bonus : null,
    armor: { base: 16, addDex: false, dexCap: null, bonus: 0, raw: '', ...a },
  });
const chainMail = armor('Chain Mail', 'Armaduras Pesadas', { base: 16 });
const bronzeArmor = armor('Bronze Armor', 'Armaduras Pesadas', {
  base: 16,
  bonus: 1,
});
const leatherOutfit = armor('Leather Outfit', 'Vestes', {
  base: 12,
  addDex: true,
  dexCap: 2,
});
const brigadine = armor('Brigadine', 'Vestes', {
  base: 14,
  addDex: true,
  dexCap: 2,
  bonus: 5,
});
const diamondVest = armor('Diamond Vest', 'Vestes', {
  base: 15,
  addDex: true,
  dexCap: 2,
  bonus: 6,
});
const scholarRobe = armor('Scholar Robe', 'Robes', {
  base: 10,
  addDex: true,
  bonus: 5,
});
const cottonRobe = armor('Cotton Robe', 'Robes', { base: 10, addDex: true });
const shield = (name: string, tier: string) =>
  snap({
    name,
    kind: 'shield',
    tier,
    slots: ['offhand'],
    enhancementBonus: 2,
    armor: { base: null, addDex: false, dexCap: null, bonus: 2, raw: '+2' },
  });
const buckler = shield('Buckler', 'F');
const platinaShield = shield('Platina Shield', 'S');

const ac = (
  slots: Record<string, unknown>,
  mods: AbilityMods = {},
  extra: Partial<Parameters<typeof computeArmorClass>[0]> = {}
) => computeArmorClass({ slots, mods, level: 1, ...extra });

test('CA: Chain Mail 16 sem DES; Bronze 17', () => {
  assert.equal(ac({ torso: copy(chainMail) }, { dex: 4 }).total, 16);
  assert.equal(ac({ torso: copy(bronzeArmor) }, { dex: 4 }).total, 17);
});

test('CA: veste soma DES até 2; DES negativo desconta', () => {
  assert.equal(ac({ torso: copy(leatherOutfit) }, { dex: 4 }).total, 14);
  assert.equal(ac({ torso: copy(leatherOutfit) }, { dex: -1 }).total, 11);
  assert.equal(ac({ torso: copy(brigadine) }, { dex: 3 }).total, 14 + 2 + 5);
  assert.equal(ac({ torso: copy(diamondVest) }, { dex: 0 }).total, 21);
});

test('CA: robe 10 + DES + N, sem teto de DES', () => {
  assert.equal(ac({ torso: copy(scholarRobe) }, { dex: 4 }).total, 19);
  assert.equal(ac({ torso: copy(cottonRobe) }, { dex: 3 }).total, 13);
});

test('CA: o refino soma', () => {
  assert.equal(ac({ torso: copy(bronzeArmor, 3) }).total, 20);
  assert.equal(ac({ torso: copy(leatherOutfit, 2) }, { dex: 1 }).total, 15);
});

test('CA: escudo +2 e o refino; Platina Shield S continua +2', () => {
  assert.equal(
    ac({ torso: copy(chainMail), offhand: copy(buckler, 9) }).total,
    27
  );
  assert.equal(ac({ offhand: copy(platinaShield) }, { dex: 1 }).total, 13);
  const parts = ac({ offhand: copy(buckler, 9) }).parts;
  assert.equal(parts.filter((p) => p.source === 'shield')[0].value, 2);
});

test('CA: sem nada, 10 + DES', () => {
  assert.equal(ac({}, { dex: 3 }).total, 13);
  assert.equal(ac({}, { dex: -2 }).total, 8);
  assert.equal(ac({}).mode, 'computed');
});

test('CA: o enhancementBonus nunca entra (escudo tem 2, mas só o +2 vale)', () => {
  const r = ac({ offhand: copy(platinaShield) });
  assert.equal(r.total, 12);
});

const acEffect = (value: number): ItemEffect => ({
  type: 'modifier',
  target: 'ac',
  value,
});
const named = (mechanics: ItemEffect[] | undefined) => ({
  key: 'k',
  scope: 's',
  name: 'Protetora',
  description: 'd',
  ...(mechanics ? { mechanics } : {}),
});

test('CA: efeito de CA em qualquer espaço soma; sem efeito não soma', () => {
  const helm = snap({
    name: 'Elmo',
    slots: ['head'],
    namedEffects: [named([acEffect(1)])],
  });
  const plain = snap({ name: 'Chapéu', slots: ['head'] });
  const old = snap({
    name: 'Anel',
    slots: ['accessory1'],
    namedEffects: [named(undefined)],
  });
  assert.equal(ac({ head: copy(helm) }).total, 11);
  assert.equal(ac({ head: copy(plain) }).total, 10);
  assert.equal(ac({ accessory1: copy(old) }).total, 10);
  const typed = snap({ slots: ['feet'], effects: [acEffect(2)] });
  assert.equal(ac({ feet: copy(typed) }).total, 12);
  // Percentual de CA não é bônus.
  const pct = snap({
    slots: ['head'],
    effects: [{ type: 'modifier', target: 'ac', value: 5, unit: 'percent' }],
  });
  assert.equal(ac({ head: copy(pct) }).total, 10);
});

const rulesFor = (cls: string, arch: string | null, level: number) =>
  classAcRules(cls, arch, level);

test('classe: Dançarino soma CAR e o fixo por nível; some com Robe e escudo', () => {
  const run = (level: number, slots: Record<string, unknown> = {}) =>
    computeArmorClass({
      slots,
      mods: { dex: 2, cha: 3 },
      level,
      classRules: rulesFor('dancarino', null, level),
    }).total;
  assert.equal(run(1), 10 + 2 + 3);
  assert.equal(run(5), 10 + 2 + 3 + 1);
  assert.equal(run(10), 16 + 1);
  assert.equal(run(15), 16 + 2);
  assert.equal(run(20), 16 + 3);
  assert.equal(run(5, { torso: copy(scholarRobe) }), 10 + 2 + 5);
  assert.equal(run(5, { offhand: copy(buckler) }), 10 + 2 + 2);
});

test('classe: Lâmina Fantasma e Ceifador Temporal começam no nível certo', () => {
  assert.equal(rulesFor('ilusionista', 'lamina-fantasma', 4).length, 0);
  assert.equal(rulesFor('ilusionista', 'mesmerista', 9).length, 0);
  assert.equal(
    rulesFor('ilusionista', 'lamina-fantasma', 5)[0].key.startsWith('lamina'),
    true
  );
  const lamina = (level: number) =>
    computeArmorClass({
      slots: {},
      mods: { dex: 0, cha: 2 },
      level,
      classRules: rulesFor('ilusionista', 'lamina-fantasma', level),
    }).total;
  assert.equal(lamina(4), 10);
  assert.equal(lamina(5), 13);
  assert.equal(lamina(10), 14);

  const ceif = (level: number) =>
    computeArmorClass({
      slots: {},
      mods: { dex: 1, int: 3 },
      level,
      classRules: rulesFor('mago-do-tempo', 'ceifador-temporal', level),
    }).total;
  assert.equal(ceif(2), 11);
  assert.equal(ceif(3), 14);
  assert.equal(ceif(7), 15);
  assert.equal(ceif(13), 16);
  assert.equal(ceif(19), 17);
  assert.equal(ceif(20), 17);
  // Com armadura a regra some.
  assert.equal(
    computeArmorClass({
      slots: { torso: copy(chainMail) },
      mods: { int: 3 },
      level: 7,
      classRules: rulesFor('mago-do-tempo', 'ceifador-temporal', 7),
    }).total,
    16
  );
});

test('classe: a tabela aceita qualquer atributo (CON)', () => {
  const total = computeArmorClass({
    slots: {},
    mods: { dex: 1, con: 4 },
    level: 6,
    classRules: [
      {
        key: 'teste',
        label: 'Futura',
        classSlug: 'futura',
        minLevel: 2,
        ability: 'con',
        flatByLevel: [{ level: 6, value: 2 }],
        requires: { noArmor: true, noShield: false },
      },
    ],
  }).total;
  assert.equal(total, 10 + 1 + 4 + 2);
});

test('ajustes somam; a CA fixada vence tudo; texto antigo vira legacy', () => {
  const r = ac(
    { torso: copy(chainMail) },
    {},
    {
      adjustments: [
        { value: 2, reason: 'Bênção' },
        { value: -1, reason: 'Maldição' },
      ],
    }
  );
  assert.equal(r.total, 17);
  assert.deepEqual(
    r.parts.slice(-2).map((p) => p.source),
    ['adjustment', 'adjustment']
  );

  const fixed = ac(
    { torso: copy(chainMail) },
    {},
    {
      adjustments: [{ value: 2, reason: 'x' }],
      override: { value: 30, reason: 'Forma de dragão' },
    }
  );
  assert.equal(fixed.mode, 'override');
  assert.equal(fixed.total, 30);

  const legacy = ac({ torso: 'Cota de malha' }, { dex: 3 }, { legacyAc: '15' });
  assert.equal(legacy.mode, 'legacy');
  assert.equal(legacy.total, 15);
  assert.equal(legacy.legacyValue, 15);
  const legacyShield = ac(
    { offhand: { name: 'Escudo', description: '' } },
    {},
    { legacyAc: 12 }
  );
  assert.equal(legacyShield.mode, 'legacy');
  assert.equal(ac({ torso: 'x' }).legacyValue, undefined);
  // Arma em texto antigo na mão secundária não trava a CA.
  const legacyOffWeapon = ac({ offhand: 'Adaga' }, { dex: 2 });
  assert.equal(legacyOffWeapon.mode, 'computed');
  assert.equal(legacyOffWeapon.total, 12);

  // A CA fixada vence até o modo antigo.
  assert.equal(
    ac(
      { torso: 'x' },
      {},
      { legacyAc: 9, override: { value: 20, reason: 'r' } }
    ).mode,
    'override'
  );
});

test('CA: grupos por origem, "não somam" e a conta que sobra sob a CA fixada', () => {
  const r = computeArmorClass({
    slots: {
      torso: copy(chainMail),
      offhand: copy(buckler, 1),
      head: copy(cottonRobe),
    },
    mods: { dex: 2, cha: 3 },
    level: 5,
    classRules: classAcRules('dancarino', null, 5),
    adjustments: [{ value: 2, reason: 'Bênção' }],
  });
  assert.deepEqual(
    r.groups.map((g) => [g.key, g.slot, g.subtotal]),
    [
      ['armor', 'torso', 16],
      ['shield', 'offhand', 3],
      ['adjustments', null, 2],
    ]
  );
  assert.equal(r.groups[0].absolute, true);
  assert.equal(r.groups[2].adjustment, true);
  assert.equal(r.total, 21);
  assert.equal(r.calculated, 21);
  assert.deepEqual(
    r.skipped.map((x) => x.names),
    [['Cotton Robe'], ['Dançarino']]
  );
  const dexNote = computeArmorClass({
    slots: { torso: copy(diamondVest) },
    mods: { dex: 4 },
    level: 1,
  }).groups[0].parts.find((p) => p.term === 'DES');
  assert.equal(dexNote?.note, 'máx 2 · DES é +4');

  const fixed = computeArmorClass({
    slots: { torso: copy(chainMail) },
    mods: {},
    level: 1,
    override: { value: 30, reason: 'Forma de dragão' },
  });
  assert.equal(fixed.total, 30);
  assert.equal(fixed.calculated, 16);
  assert.equal(fixed.groups.length, 1);
  assert.equal(fixed.override?.reason, 'Forma de dragão');
  const legacy = computeArmorClass({
    slots: { torso: 'Cota de malha' },
    mods: {},
    level: 1,
    override: { value: 30, reason: 'x' },
  });
  assert.equal(legacy.calculated, null);
  assert.deepEqual(
    computeArmorClass({ slots: { torso: 'Cota de malha' }, mods: {}, level: 1 })
      .legacyNames,
    ['Cota de malha']
  );
});

test('sanitize: limites dos ajustes e da CA fixada', () => {
  assert.deepEqual(sanitizeAcAdjustments(undefined), []);
  assert.deepEqual(sanitizeAcAdjustments([{ value: 3, reason: '  Anel  ' }]), [
    { value: 3, reason: 'Anel' },
  ]);
  const bad = (raw: unknown) =>
    assert.throws(() => sanitizeAcAdjustments(raw), EquipmentError);
  bad('x');
  bad(Array.from({ length: 11 }, () => ({ value: 1, reason: 'r' })));
  bad([{ value: 0, reason: 'r' }]);
  bad([{ value: 21, reason: 'r' }]);
  bad([{ value: -21, reason: 'r' }]);
  bad([{ value: 1.5, reason: 'r' }]);
  bad([{ value: 1, reason: '  ' }]);
  bad([{ value: 1, reason: 'a'.repeat(81) }]);
  assert.equal(
    sanitizeAcAdjustments(
      Array.from({ length: 10 }, () => ({ value: -20, reason: 'a'.repeat(80) }))
    ).length,
    10
  );

  assert.equal(sanitizeAcOverride(null), null);
  assert.deepEqual(sanitizeAcOverride({ value: 0, reason: 'r' }), {
    value: 0,
    reason: 'r',
  });
  assert.deepEqual(
    sanitizeAcOverride({ value: 60, reason: 'a'.repeat(120) })?.value,
    60
  );
  const badO = (raw: unknown) =>
    assert.throws(() => sanitizeAcOverride(raw), EquipmentError);
  badO({ value: 61, reason: 'r' });
  badO({ value: -1, reason: 'r' });
  badO({ value: 5, reason: '' });
  badO({ value: 5, reason: 'a'.repeat(121) });
  badO(7);
});

// ── Armas ──────────────────────────────────────────────────
const dmg = (over: Partial<IItemDamage>): IItemDamage => ({
  count: 1,
  die: 8,
  abilities: [],
  bonus: 0,
  raw: '',
  ...over,
});
const weapon = (
  name: string,
  category: string,
  damage: Partial<IItemDamage>,
  over: Partial<IItemSnapshot> = {},
  range: string | null = null
): IItemSnapshot =>
  snap({
    name,
    kind: 'weapon',
    categoryName: category,
    categoryKey: `t17:${category.toLowerCase().replace(/ /g, '-')}`,
    slots: ['hand'],
    weapon: {
      damage: dmg(damage),
      range,
      extraRange: null,
      shots: null,
      reload: null,
    },
    ...over,
  });

const line = (
  w: ISlotCopy,
  mods: AbilityMods = {},
  o: Partial<Parameters<typeof computeWeaponLine>[1]> = {}
) => {
  const r = computeWeaponLine(w, {
    mods,
    proficiencyBonus: 2,
    weaponProficiencies: 'Todas as armas',
    offhandEmpty: true,
    ...o,
  });
  assert.ok(r);
  return r;
};

const longbow = weapon(
  'Longbow',
  'Arcos',
  { die: 12, abilities: ['dex'] },
  { twoHanded: true, properties: ['Distância: 45m a 182m', 'Acuidade'] },
  '45m a 182m'
);
const diamondBow = weapon(
  'Crescent Bow',
  'Arcos',
  { die: 12, abilities: ['dex'], bonus: 6 },
  { tier: 'S', twoHanded: true, properties: ['Distância: 45m a 182m'] },
  '45m a 182m'
);

test('duas armas: a da secundária tem dano e acerto, sem Versátil em duas mãos', () => {
  const pistol = weapon('Pistola', 'Armas de fogo', {
    die: 6,
    abilities: ['dex'],
  });
  const r = line(
    copy(pistol),
    { dex: 3 },
    { grip: 'one', offhandEmpty: false }
  );
  assert.equal(r.damage.expression, '1d6+3');
  assert.equal(r.attack.total, 3 + 2);
  const spear = weapon(
    'Lança',
    'Armas de Haste',
    { die: 6, abilities: ['str'] },
    { properties: ['Versátil (2d6)'] }
  );
  const off = line(
    copy(spear),
    { str: 2 },
    { grip: 'one', offhandEmpty: false }
  );
  assert.equal(off.damage.expression, '1d6+2');
});

test('arma: Longbow d12 + DES', () => {
  const r = line(copy(longbow), { dex: 3 });
  assert.equal(r.damage.expression, '1d12+3');
  assert.equal(r.ability?.key, 'dex');
  assert.equal(r.attack.total, 3 + 2);
  assert.equal(r.critMultiplier, 2);
});

test('arma: Diamond +6 com refino 3 e o texto do dano', () => {
  const r = line(copy(diamondBow, 3), { dex: 3 });
  assert.equal(r.damage.text, '1d12 + DES 3 + 6 + refino 3 = 1d12+12');
  assert.equal(r.attack.total, 3 + 2 + 6 + 3);
  assert.deepEqual(
    r.attack.parts.map((p) => p.source),
    ['ability', 'proficiency', 'tier', 'refine']
  );
});

test('arma: Dirk "*" usa o maior entre FOR e DES; Oak Staff, FOR/SAB', () => {
  const dirk = weapon(
    'Dirk',
    'Facas',
    { abilities: ['str', 'dex'] },
    { properties: ['Leve'] }
  );
  const a = line(copy(dirk), { str: 1, dex: 4 });
  assert.equal(a.ability?.key, 'dex');
  assert.equal(a.ability?.reason, 'highest');
  assert.equal(line(copy(dirk), { str: 5, dex: 4 }).ability?.key, 'str');
  const staff = weapon('Oak Staff', 'Cajados', { abilities: ['str', 'wis'] });
  const s = line(copy(staff), { str: 0, wis: 3 });
  assert.equal(s.ability?.key, 'wis');
  assert.equal(s.damage.expression, '1d8+3');
  assert.equal(s.attack.total, 3 + 0 + 2);
});

test('arma: rifle "12 + N" e Fuzil "10 + N" são fixos, sem atributo; acerto usa DES', () => {
  const rifle = weapon('Rifle', 'Rifles', {
    count: 0,
    die: null,
    fixed: 12,
    bonus: 2,
  });
  const r = line(copy(rifle, 2), { dex: 3, str: 5 });
  assert.equal(r.ability, null);
  assert.equal(r.damage.dice, null);
  assert.equal(r.damage.expression, '16');
  assert.equal(r.damage.text, '12 + 2 + refino 2 = 16');
  assert.equal(r.attack.parts[0].label, 'DES');
  const fuzil = weapon('Fuzil', 'Fuzil', {
    count: 0,
    die: null,
    fixed: 10,
    bonus: 0,
  });
  assert.equal(line(copy(fuzil)).damage.expression, '10');
});

test('arma: fogo antigo "d8" sem atributo nem +N; Lança-Chamas x4', () => {
  const musket = weapon('Espingarda', 'Armas de fogo antigas e modernas', {
    die: 8,
    type: 'perfurante',
  });
  const m = line(copy(musket), { dex: 2, str: 4 });
  assert.equal(m.damage.expression, '1d8');
  assert.equal(m.ability, null);
  const flame = weapon(
    'Lança-Chamas',
    'Armas de fogo antigas e modernas',
    { die: 8, critMultiplier: 4 },
    {},
    '4m'
  );
  assert.equal(line(copy(flame)).critMultiplier, 4);
});

const sword = weapon(
  'Long Sword',
  'Espadas',
  { die: 10, abilities: ['str'], bonus: 2 },
  { properties: ['Versátil (2d6)'] }
);

test('versátil: uma e duas mãos; duas com a secundária ocupada avisa', () => {
  const one = line(copy(sword, 1), { str: 3 }, { grip: 'one' });
  assert.equal(one.damage.expression, '1d10+6');
  assert.equal(one.versatile?.twoHand.expression, '2d6+6');
  assert.equal(one.versatile?.oneHand.expression, '1d10+6');
  const two = line(copy(sword, 1), { str: 3 }, { grip: 'two' });
  assert.equal(two.damage.expression, '2d6+6');
  assert.equal(two.grip, 'two');
  const blocked = line(
    copy(sword, 1),
    { str: 3 },
    { grip: 'two', offhandEmpty: false }
  );
  assert.equal(blocked.damage.expression, '1d10+6');
  assert.equal(blocked.grip, 'one');
  assert.ok(blocked.warnings.some((w) => w.type === 'two-hand-blocked'));
  // Arma sem versátil ignora o pedido.
  assert.equal(
    line(copy(longbow), { dex: 1 }, { grip: 'two' }).versatile,
    null
  );
});

const steelLong = (over: Partial<IItemSnapshot> = {}) => {
  const w = weapon(
    'Espada Longa de Aço',
    'Espadas',
    { die: 8, abilities: ['str'], bonus: 1 },
    { properties: ['Versátil'], ...over }
  );
  w.weapon!.twoHand = dmg({ die: 10, abilities: ['str'], bonus: 0 });
  return w;
};

test('twoHand próprio: 1 mão 1d8+4, 2 mãos 1d10+3, acerto da forma ativa', () => {
  const w = copy(steelLong());
  const one = line(w, { str: 3 }, { grip: 'one' });
  assert.equal(one.damage.expression, '1d8+4');
  assert.equal(one.versatile?.twoHand.expression, '1d10+3');
  const oneHit = one.attack.parts.find((p) => p.label === 'Bônus da arma');
  assert.equal(oneHit?.value, 1);
  const two = line(w, { str: 3 }, { grip: 'two' });
  assert.equal(two.damage.expression, '1d10+3');
  assert.equal(two.grip, 'two');
  assert.equal(
    two.attack.parts.find((p) => p.label === 'Bônus da arma'),
    undefined
  );
  assert.equal(two.attack.total, one.attack.total - 1);
});

test('twoHand com a secundária ocupada bloqueia e volta para 1 mão', () => {
  const r = line(
    copy(steelLong()),
    { str: 3 },
    { grip: 'two', offhandEmpty: false }
  );
  assert.equal(r.grip, 'one');
  assert.equal(r.damage.expression, '1d8+4');
  assert.ok(r.warnings.some((w) => w.type === 'two-hand-blocked'));
});

test('twoHand sem a propriedade Versátil não é versátil', () => {
  const r = line(
    copy(steelLong({ properties: [] })),
    { str: 3 },
    { grip: 'two' }
  );
  assert.equal(r.versatile, null);
  assert.equal(r.damage.expression, '1d8+4');
});

test('Acuidade: maior entre FOR e DES, dizendo qual entrou', () => {
  const rapier = weapon(
    'Rapier',
    'Rapieras',
    { die: 10, abilities: ['str'] },
    { properties: ['Acuidade'] }
  );
  const r = line(copy(rapier), { str: 1, dex: 4 });
  assert.equal(r.ability?.key, 'dex');
  assert.equal(r.ability?.reason, 'finesse');
  assert.equal(line(copy(rapier), { str: 4, dex: 1 }).ability?.key, 'str');
  assert.equal(line(copy(rapier), { str: 2, dex: 2 }).ability?.key, 'str');
});

test('modificador negativo no dano e no acerto', () => {
  const r = line(copy(sword), { str: -1 });
  assert.equal(r.damage.expression, '1d10+1');
  assert.equal(r.damage.text, '1d10 + FOR -1 + 2 = 1d10+1');
  assert.equal(
    line(copy(weapon('X', 'Espadas', { abilities: ['str'] })), { str: -2 })
      .damage.expression,
    '1d8-2'
  );
});

test('extras normais e de crítico; retrato sem mechanics', () => {
  const blast = snap({
    ...weapon('Espada', 'Espadas', { abilities: ['str'] }),
    namedEffects: [
      named([
        { type: 'damage', dice: '1d6', element: 'fogo' },
        { type: 'damage', dice: '1d10', element: 'fogo', when: 'crit' },
        { type: 'damage', dice: '1d4' },
      ]),
    ],
  });
  const r = line(copy(blast), { str: 1 });
  assert.deepEqual(r.extras, [
    { dice: '1d6', element: 'fogo', elementLabel: 'Fogo' },
    { dice: '1d4', element: null, elementLabel: null },
  ]);
  assert.deepEqual(r.critExtras, [
    { dice: '1d10', element: 'fogo', elementLabel: 'Fogo' },
  ]);
  const oldSnap = snap({
    ...weapon('Velha', 'Espadas', { abilities: ['str'] }),
    namedEffects: [named(undefined)],
  });
  const o = line(copy(oldSnap), { str: 1 });
  assert.deepEqual([o.extras, o.critExtras], [[], []]);
});

test('Rapiera E sem +1 por engano', () => {
  const swift = weapon(
    'Swift Rapier',
    'Rapieras',
    { die: 10, abilities: ['dex'], bonus: 0 },
    { tier: 'E', enhancementBonus: null }
  );
  const r = line(copy(swift), { dex: 2 });
  assert.equal(r.damage.expression, '1d10+2');
  assert.equal(r.attack.total, 2 + 2);
});

test('alcance com refino, só à distância', () => {
  // O refino soma só na distância MÁXIMA; a mínima se mantém.
  assert.equal(rangeWithRefine('45m a 182m', 2), '45m a 184m');
  assert.equal(rangeWithRefine('45m a 182m', 0), '45m a 182m');
  assert.equal(rangeWithRefine('4m', 3), '7m');
  assert.equal(line(copy(longbow, 2), { dex: 0 }).range, '45m a 184m');
  assert.equal(line(copy(longbow, 2), { dex: 0 }).rangeBase, '45m a 182m');
  const dirk = weapon(
    'Dirk',
    'Facas',
    { abilities: ['str'] },
    { properties: ['Arremesso 6m a 18m'] },
    '6m a 18m'
  );
  assert.equal(line(copy(dirk, 3)).range, '6m a 18m');
  const flame = weapon(
    'Lança-Chamas',
    'Armas de fogo antigas e modernas',
    { die: 8 },
    {},
    '4m'
  );
  assert.equal(line(copy(flame, 2)).range, '6m');
});

test('proficiência: reconhecida, "todas as armas" e desconhecida', () => {
  assert.equal(
    isProficientWith('Armas simples, Espadas e Arcos', 'Espadas'),
    true
  );
  assert.equal(isProficientWith('Espada, Bastão', 'Bastões'), true);
  assert.equal(isProficientWith('Armas de Haste', 'Armas de Haste'), true);
  assert.equal(
    isProficientWith('Armas de fogo', 'Armas de fogo antigas e modernas'),
    true
  );
  assert.equal(isProficientWith('Todas as armas', 'Rifles'), true);
  assert.equal(isProficientWith('Adagas', 'Facas'), false);
  assert.equal(isProficientWith('', 'Facas'), false);
  assert.equal(isProficientWith(null, 'Facas'), false);

  const known = line(
    copy(sword),
    { str: 1 },
    { weaponProficiencies: 'Espadas', proficiencyBonus: 3 }
  );
  assert.equal(known.attack.proficient, true);
  assert.equal(known.attack.total, 1 + 3 + 2);
  assert.equal(known.warnings.length, 0);

  const unknown = line(
    copy(sword),
    { str: 1 },
    { weaponProficiencies: 'Cajados', proficiencyBonus: 3 }
  );
  assert.equal(unknown.attack.proficient, false);
  assert.equal(unknown.attack.total, 1 + 2);
  assert.ok(unknown.warnings.some((w) => w.type === 'proficiency-unknown'));
});

test('proficiência: a decisão da staff por categoria vale antes do texto', () => {
  const opts = { weaponProficiencies: 'Cajados', proficiencyBonus: 3 };
  const key = sword.categoryKey;
  // O texto não reconhece, a staff diz que é proficiente.
  const yes = line(
    copy(sword),
    { str: 1 },
    { ...opts, weaponOverrides: { [key]: true } }
  );
  assert.equal(yes.attack.proficient, true);
  assert.equal(yes.attack.recognized, false);
  assert.equal(yes.attack.override, true);
  assert.equal(yes.attack.total, 1 + 3 + 2);
  assert.equal(yes.warnings.length, 0);
  // O texto reconhece, a staff diz que não é.
  const no = line(
    copy(sword),
    { str: 1 },
    {
      weaponProficiencies: 'Espadas',
      proficiencyBonus: 3,
      weaponOverrides: { [key]: false },
    }
  );
  assert.equal(no.attack.proficient, false);
  assert.equal(no.attack.recognized, true);
  assert.equal(no.attack.total, 1 + 2);
  // Decisão de outra categoria não vale.
  const other = line(
    copy(sword),
    { str: 1 },
    { ...opts, weaponOverrides: { 't17:facas': true } }
  );
  assert.equal(other.attack.proficient, false);
  assert.ok(other.warnings.some((w) => w.type === 'proficiency-unknown'));
  assert.equal(isProficientWith('Cajados', 'Espadas', true), true);
  assert.equal(isProficientWith('Espadas', 'Espadas', false), false);
});

test('proficiência por treino escrita à mão: só o item inteiro', () => {
  const can = (list: string[], training: string) =>
    isProficientWith(list, 'Espadas', null, training);
  assert.equal(can(['Armas simples'], 'Simples'), true);
  assert.equal(can(['Armas simples'], 'Marcial'), false);
  assert.equal(can(['Armas marciais'], 'Marcial'), true);
  assert.equal(can(['Armas simples e marciais.'], 'Marcial'), true);
  assert.equal(can(['Armas simples, marciais e exóticas'], 'Exótica'), true);
  assert.equal(can(['Armas simples e marciais'], 'Exótica'), false);
  assert.equal(can(['Arcos', 'Armas exóticas'], 'Exótica'), true);
  assert.equal(can(['Armas marciais de Acuidade'], 'Marcial'), false);
  assert.equal(can(['Armas simples e Armas de Monge'], 'Marcial'), false);
  assert.equal(can(['Armas simples'], ''), false);
  assert.equal(
    isProficientWith('Armas simples; Arcos', 'Espadas', null, 'Simples'),
    true
  );
  assert.equal(
    isProficientWith(['Armas simples'], 'Espadas', false, 'Simples'),
    false
  );
});

test('sanitize: decisões de proficiência por categoria', () => {
  assert.deepEqual(sanitizeWeaponOverrides(undefined), {});
  assert.deepEqual(
    sanitizeWeaponOverrides({ 't17:arcos': true, facas: false }),
    {
      't17:arcos': true,
      facas: false,
    }
  );
  for (const bad of [
    [true],
    'x',
    { 't17:arcos': 'sim' },
    { 't17:arcos': 1 },
    { 'a.b': true },
    { $where: true },
    { '': true },
  ]) {
    assert.throws(() => sanitizeWeaponOverrides(bad), EquipmentError);
  }
});

test('desarmado: 1d4 + FOR, acerto FOR + proficiência', () => {
  const r = computeUnarmedLine({
    mods: { str: 3, dex: 5 },
    proficiencyBonus: 2,
  });
  assert.equal(r.damage.expression, '1d4+3');
  assert.equal(r.damage.text, '1d4 + FOR 3 = 1d4+3');
  assert.equal(r.attack.total, 3 + 2);
  assert.equal(r.attack.proficient, true);
  assert.equal(r.range, null);
  assert.equal(r.versatile, null);
  const weak = computeUnarmedLine({ mods: { str: -1 }, proficiencyBonus: 2 });
  assert.equal(weak.damage.expression, '1d4-1');
  assert.equal(weak.attack.total, 1);
});

test('versátil: a mão secundária ocupada (escudo, arma ou texto) trava as duas mãos', () => {
  const slot = (c: ISlotCopy) => ({
    snapshot: c.snapshot,
    refine: c.refine,
    itemId: 'a'.repeat(24),
  });
  assert.equal(isOffhandEmpty({}), true);
  assert.equal(isOffhandEmpty({ offhand: null }), true);
  assert.equal(isOffhandEmpty({ offhand: slot(copy(buckler)) }), false);
  assert.equal(isOffhandEmpty({ offhand: slot(copy(sword)) }), false);
  assert.equal(isOffhandEmpty({ offhand: 'Escudo velho' }), false);
  const withShield = line(
    copy(sword, 1),
    { str: 3 },
    {
      grip: 'two',
      offhandEmpty: isOffhandEmpty({ offhand: slot(copy(buckler)) }),
    }
  );
  assert.equal(withShield.grip, 'one');
  assert.ok(withShield.warnings.some((w) => w.type === 'two-hand-blocked'));
});

test('não arma devolve null', () => {
  assert.equal(
    computeWeaponLine(copy(chainMail), {
      mods: {},
      proficiencyBonus: 2,
      offhandEmpty: true,
    }),
    null
  );
});

test('twoHand malformado cai no "Versátil (NdY)" sem "undefined"', () => {
  const bads: unknown[] = [
    undefined,
    null,
    {},
    { count: 1 },
    { die: 10, bonus: 0 },
    { count: '1', die: 10, bonus: 0 },
  ];
  for (const bad of bads) {
    const w = weapon(
      'Espada',
      'Espadas',
      { die: 8, abilities: ['str'], bonus: 1 },
      { properties: ['Versátil (1d10)'] }
    );
    (w.weapon as { twoHand?: unknown }).twoHand = bad;
    const r = line(copy(w), { str: 3 }, { grip: 'two' });
    assert.equal(r.damage.expression, '1d10+4', JSON.stringify(bad));
    assert.ok(!r.damage.expression.includes('undefined'));
  }
});

test('twoHand de dano fixo (die null + fixed) é calculado e validado', () => {
  const w = weapon(
    'Fuzil',
    'Espadas',
    { die: 8, abilities: ['str'], bonus: 1 },
    { properties: ['Versátil'] }
  );
  w.weapon!.twoHand = dmg({
    count: 0,
    die: null,
    fixed: 12,
    abilities: ['str'],
    bonus: 0,
  });
  const r = line(copy(w), { str: 3 }, { grip: 'two' });
  assert.equal(r.grip, 'two');
  assert.equal(r.damage.expression, '15');
  assert.ok(validTwoHand(w.weapon!.twoHand));
  assert.equal(validTwoHand({ count: 0, die: null, bonus: 0 }), null);
  assert.ok(validTwoHand({ count: 1, die: 10, bonus: 0 }));
  assert.equal(validTwoHand({}), null);
});

test('resolveGrip: automático, ocupada, 1 mão escolhida', () => {
  assert.equal(resolveGrip('auto', true), 'two');
  assert.equal(resolveGrip('auto', false), 'one');
  assert.equal(resolveGrip('two', false), 'one');
  assert.equal(resolveGrip('one', true), 'one');
  assert.equal(resolveGrip('two', true), 'two');
});

console.log(`\n${passed} passed`);
