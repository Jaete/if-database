/**
 * Regras de XP e de subida de nível, só puras (sem banco). `npm run test:levelup`.
 * As que usam o banco estão em levelUp.db.test.ts, atrás de ALLOW_DB_TESTS=1.
 */
import assert from 'node:assert/strict';
import { FREE_TEXT_MAX } from '../lib/catalogPicks';
import { canonicalizeChoices } from '../services/levelUp.service';
import {
  MAX_LEVEL,
  XP_TO_NEXT,
  creatureXp,
  earnedLevel,
  xpProgress,
} from '../lib/xp';
import {
  type ILevelPlan,
  hpGainOf,
  normalizeFeaturePick,
  parseHitDie,
  spellNeed,
} from '../lib/levelUp';

let passed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

async function pure() {
  console.log('Regras puras');
  await test('tabela: 500 no 1 e 100.000 no 20', () => {
    assert.equal(XP_TO_NEXT[1], 500);
    assert.equal(XP_TO_NEXT[20], 100000);
    assert.equal(XP_TO_NEXT.length, 21);
  });
  await test('sobra passa adiante e uma concessão cobre vários níveis', () => {
    // 6 → 7 custa 2750, 7 → 8 custa 3250: 6.000 cobre os dois.
    assert.equal(earnedLevel(6, 6000), 8);
    assert.equal(xpProgress(6, 6000).into, 6000 - 2750 - 3250);
    assert.equal(earnedLevel(6, 2749), 6);
    assert.equal(earnedLevel(6, 2750), 7);
  });
  await test('no 20 a XP acumula sem limite e o nível não passa de MAX_LEVEL', () => {
    assert.equal(earnedLevel(20, 10_000_000), MAX_LEVEL);
    assert.equal(xpProgress(20, 10_000_000).needed, null);
    assert.equal(xpProgress(20, 10_000_000).into, 10_000_000);
  });
  await test('XP negativa nunca baixa o nível', () => {
    assert.equal(earnedLevel(6, -400), 6);
    assert.equal(earnedLevel(1, -1), 1);
    assert.equal(xpProgress(6, -400).into, -400);
  });
  await test('criatura: 200 ±50 por nível, mínimo 20, pelo nível selado', () => {
    assert.equal(creatureXp(8, 6), 300);
    assert.equal(creatureXp(5, 6), 150);
    assert.equal(creatureXp(1, 20), 20);
  });
  await test('dado de vida lido das grafias do códice', () => {
    assert.deepEqual(parseHitDie('1d8 (ou 5) + modificador de Constituição'), {
      die: 8,
      fixed: 5,
    });
    assert.deepEqual(parseHitDie('1d10(ou 6) + seu modificador'), {
      die: 10,
      fixed: 6,
    });
    assert.deepEqual(parseHitDie('1d12 (ou 8 ) + Modificador'), {
      die: 12,
      fixed: 8,
    });
    assert.deepEqual(parseHitDie('d6 + Modificador de Constituição', 'd6'), {
      die: 6,
      fixed: 4,
    });
    assert.equal(parseHitDie('', ''), null);
  });
  await test('vida do nível: CON só neste nível, mínimo 1', () => {
    assert.equal(hpGainOf(5, 3), 8);
    assert.equal(hpGainOf(1, -3), 1);
  });
  await test('magias: uma por espaço novo, limitada pelo total que cabe e pelo grimório', () => {
    assert.equal(spellNeed({ slotsNew: 2, room: 5, available: 0 }), 0);
    assert.equal(spellNeed({ slotsNew: 2, room: 5, available: 9 }), 2);
    assert.equal(spellNeed({ slotsNew: 2, room: 1, available: 9 }), 1);
    assert.equal(spellNeed({ slotsNew: 0, room: 4, available: 9 }), 0);
  });
}

// ── Escolhas canônicas ───────────────────────────────────

const basePlan = (over: Partial<ILevelPlan> = {}): ILevelPlan => ({
  level: 8,
  earned: 8,
  className: 'Teste',
  playerName: 'x',
  proficiency: { from: 3, to: 3 },
  autoFeatures: [],
  featureChoices: [],
  archetype: null,
  classTalentSlots: 0,
  branch: null,
  archetypeSlug: null,
  archetypeFeaturesOwned: [],
  catalogPicks: [],
  grantPicks: [],
  featurePicks: [],
  milestone: null,
  talentOptions: [],
  attributes: {
    str: { total: 10, base: 10 },
    dex: { total: 10, base: 10 },
    con: { total: 14, base: 14 },
    int: { total: 10, base: 10 },
    wis: { total: 10, base: 10 },
    cha: { total: 10, base: 10 },
  },
  spells: {
    slots: [],
    prevSlots: [],
    adds: [],
    maxCircle: 0,
    need: 0,
    room: 0,
    options: [],
  },
  cantrips: { need: 0, capacity: 0, options: [] },
  hp: {
    mode: 'dice',
    manualMax: 15,
    die: 8,
    fixed: 5,
    formula: '',
    conMod: 2,
    current: 40,
    roll: null,
  },
  sealed: null,
  ...over,
});
const talent = (key: string, stackable = false) => ({
  key,
  name: key,
  scope: 'class' as const,
  description: '',
  prerequisites: '',
  ok: true,
  missing: [],
  stackable,
});
const admin = { isStaff: true };
const owner = { isStaff: false };

async function canonical() {
  console.log('Escolhas canônicas');
  await test('concessão com escolha: valida contra as opções do plano', () => {
    const plan = basePlan({
      grantPicks: [
        {
          id: 'feature:atirador:estilo#g1',
          origin: 'Estilo',
          need: 1,
          options: [
            { name: 'A', description: '', ok: true, missing: [] },
            {
              name: 'Nova',
              description: '',
              offCatalog: true,
              ok: true,
              missing: [],
            },
            {
              name: 'Presa',
              description: '',
              ok: false,
              missing: ['talento X'],
            },
          ],
        },
      ],
    });
    const ask = (grantPicks: object[], who = owner) =>
      canonicalizeChoices(plan, { hp: { mode: 'fixed' }, grantPicks }, who);
    const id = 'feature:atirador:estilo#g1';
    const ok = ask([{ grant: id, name: 'Nova' }]);
    assert.ok('choices' in ok);
    assert.deepEqual(ok.choices.grantPicks, [{ grant: id, name: 'Nova' }]);
    assert.ok('error' in ask([]), 'obrigatória');
    assert.ok('error' in ask([{ grant: id, name: 'Inventada' }]));
    assert.ok(
      'error' in
        ask([
          { grant: id, name: 'A' },
          { grant: id, name: 'Nova' },
        ])
    );
    assert.ok(
      'error' in
        ask([
          { grant: 'outra#g1', name: 'A' },
          { grant: id, name: 'A' },
        ])
    );
    assert.ok('error' in ask([{ grant: id, name: 'Presa' }]), 'travada');
    assert.ok('choices' in ask([{ grant: id, name: 'Presa' }], admin), 'staff');
  });
  await test('lista: item travado só a staff escolhe; need cabe nos livres', () => {
    const plan = basePlan({
      catalogPicks: [
        {
          slug: 'poderes-de-furia',
          name: 'Poderes de Fúria',
          description: '',
          need: 1,
          needStaff: 1,
          taken: [],
          options: [
            {
              name: 'Livre',
              description: '',
              requirement: '',
              ok: true,
              missing: [],
            },
            {
              name: 'Travado',
              description: '',
              requirement: 'Berserker 8',
              ok: false,
              missing: ['Berserker 8'],
            },
          ],
        },
      ],
    });
    const ask = (item: string, who = owner) =>
      canonicalizeChoices(
        plan,
        {
          hp: { mode: 'fixed' },
          catalogPicks: [{ catalog: 'poderes-de-furia', item }],
        },
        who
      );
    assert.ok('choices' in ask('Livre'));
    assert.ok('error' in ask('Travado'), 'dono');
    assert.ok('choices' in ask('Travado', admin), 'staff');
  });
  await test('característica injetada é recusada quando o nível não tem escolha', () => {
    const r = canonicalizeChoices(
      basePlan(),
      { features: ['Poder Supremo'], hp: { mode: 'fixed' } },
      owner
    );
    assert.ok('error' in r);
  });
  await test('característica fora das opções é recusada; campo ausente é erro, não exceção', () => {
    const plan = basePlan({
      featureChoices: [
        {
          raw: 'A | B',
          options: [
            { name: 'A', description: '' },
            { name: 'B', description: '' },
          ],
        },
      ],
    });
    assert.ok(
      'error' in
        canonicalizeChoices(
          plan,
          { features: ['C'], hp: { mode: 'fixed' } },
          owner
        )
    );
    assert.ok(
      'error' in canonicalizeChoices(plan, { hp: { mode: 'fixed' } }, owner)
    );
    assert.ok('error' in canonicalizeChoices(plan, null, owner));
    assert.ok(
      'error' in
        canonicalizeChoices(
          plan,
          { features: 'A', hp: { mode: 'fixed' } },
          owner
        )
    );
  });
  await test('o resultado só leva campos validados (nada do corpo cru)', () => {
    const r = canonicalizeChoices(
      basePlan(),
      {
        features: [],
        hp: { mode: 'fixed', extra: 1 },
        foo: 'bar',
        archetypeFeatures: ['x'],
      },
      owner
    );
    assert.ok('error' in r, 'arquétipo sem plano é recusado');
    const ok = canonicalizeChoices(
      basePlan(),
      { foo: 'bar', hp: { mode: 'fixed', extra: 1 } },
      owner
    );
    assert.ok('choices' in ok);
    if ('choices' in ok) {
      assert.deepEqual(Object.keys(ok.choices).sort(), [
        'archetypeFeatures',
        'cantripIds',
        'classTalentKeys',
        'features',
        'hp',
        'spellIds',
      ]);
      assert.deepEqual(ok.choices.hp, { mode: 'fixed' });
    }
  });
  await test('vida manual: o dono só informa o ganho, de 1 a 12 + CON; o admin não tem teto', () => {
    const plan = basePlan({
      hp: { ...basePlan().hp, mode: 'manual', die: null, fixed: null },
    });
    const hp = (v: number) => ({ hp: { mode: 'manual', manual: v } });
    assert.ok('error' in canonicalizeChoices(plan, hp(0), owner));
    assert.ok(
      'error' in canonicalizeChoices(plan, hp(15), owner),
      '12 + CON 2 = 14'
    );
    assert.ok('choices' in canonicalizeChoices(plan, hp(14), owner));
    assert.ok('error' in canonicalizeChoices(plan, hp(1.5), owner));
    assert.ok('choices' in canonicalizeChoices(plan, hp(500), admin));
  });
  await test('talentos de classe repetidos são recusados, salvo os que se repetem', () => {
    const base = { hp: { mode: 'fixed' } };
    const one = basePlan({
      classTalentSlots: 2,
      talentOptions: [talent('a'), talent('b')],
    });
    assert.ok(
      'error' in
        canonicalizeChoices(
          one,
          { ...base, classTalentKeys: ['a', 'a'] },
          owner
        )
    );
    assert.ok(
      'choices' in
        canonicalizeChoices(
          one,
          { ...base, classTalentKeys: ['a', 'b'] },
          owner
        )
    );
    const stack = basePlan({
      classTalentSlots: 2,
      talentOptions: [talent('a', true)],
    });
    assert.ok(
      'choices' in
        canonicalizeChoices(
          stack,
          { ...base, classTalentKeys: ['a', 'a'] },
          owner
        )
    );
  });
  await test('talento travado por nível ou talento: a jogadora é recusada, a staff passa', () => {
    const locked = {
      ...talent('a'),
      ok: false,
      missing: ['talento Saque Rápido'],
    };
    const plan = basePlan({
      classTalentSlots: 1,
      talentOptions: [locked, talent('b')],
    });
    const pick = { classTalentKeys: ['a'], hp: { mode: 'fixed' } };
    assert.ok('error' in canonicalizeChoices(plan, pick, owner));
    assert.ok('choices' in canonicalizeChoices(plan, pick, admin));
    // Repetir o que não se repete a staff também não pode.
    const dup = basePlan({
      classTalentSlots: 1,
      talentOptions: [{ ...locked, missing: ['já escolhido'] }],
    });
    assert.ok('error' in canonicalizeChoices(dup, pick, admin));
  });
  await test('lista de escolha com todos os itens travados: a jogadora não escolhe, a staff sela com 1', () => {
    const plan = basePlan({
      catalogPicks: [
        {
          slug: 'poderes',
          name: 'Poderes',
          description: '',
          need: 0,
          needStaff: 1,
          options: [
            {
              name: 'Golpe',
              description: '',
              requirement: 'Berserker 8',
              ok: false,
              missing: ['Berserker 8'],
            },
          ],
          taken: [],
        },
      ],
    });
    const hp = { mode: 'fixed' };
    const pick = { hp, catalogPicks: [{ catalog: 'poderes', item: 'Golpe' }] };
    assert.ok('error' in canonicalizeChoices(plan, pick, owner));
    assert.ok('choices' in canonicalizeChoices(plan, { hp }, owner));
    assert.ok('choices' in canonicalizeChoices(plan, pick, admin));
    assert.ok('error' in canonicalizeChoices(plan, { hp }, admin));
  });
  await test('o talento do marco não repete um já escolhido na vaga da classe', () => {
    const plan = basePlan({
      classTalentSlots: 1,
      milestone: { text: 'x' },
      talentOptions: [talent('a'), talent('b')],
    });
    const mk = (key: string) => ({
      classTalentKeys: ['a'],
      milestone: { use: 'talent', talentKey: key },
      hp: { mode: 'fixed' },
    });
    assert.ok('error' in canonicalizeChoices(plan, mk('a'), owner));
    assert.ok('choices' in canonicalizeChoices(plan, mk('b'), owner));
  });
  await test('magias: qualquer círculo até o máximo vale, sem limite por círculo', () => {
    const sp = (id: string, circle: number) => ({
      id,
      name: id,
      circle,
      school: '',
      castingTime: '',
      range: '',
      duration: '',
      description: '',
    });
    const plan = basePlan({
      spells: {
        slots: [4, 3],
        prevSlots: [4, 2],
        adds: [
          { circle: 2, add: 1 },
          { circle: 1, add: 1 },
        ],
        maxCircle: 2,
        need: 2,
        room: 2,
        options: [sp('a', 1), sp('b', 1), sp('c', 2)],
      },
    });
    const hp = { hp: { mode: 'fixed' } };
    // As duas do 1º círculo: não é mais um limite por círculo.
    assert.ok(
      'choices' in
        canonicalizeChoices(plan, { ...hp, spellIds: ['a', 'b'] }, owner)
    );
    assert.ok(
      'error' in canonicalizeChoices(plan, { ...hp, spellIds: ['a'] }, owner)
    );
    assert.ok(
      'error' in
        canonicalizeChoices(plan, { ...hp, spellIds: ['a', 'a'] }, owner)
    );
    assert.ok(
      'error' in
        canonicalizeChoices(plan, { ...hp, spellIds: ['a', 'zz'] }, owner)
    );
  });
  await test('truques: exige exatamente o número do nível, dentro do limite', () => {
    const sp = (id: string) => ({
      id,
      name: id,
      circle: 0,
      school: '',
      castingTime: '',
      range: '',
      duration: '',
      description: '',
    });
    const plan = basePlan({
      cantrips: { need: 1, capacity: 1, options: [sp('c1'), sp('c2')] },
    });
    const hp = { hp: { mode: 'fixed' } };
    assert.ok('error' in canonicalizeChoices(plan, hp, owner));
    assert.ok(
      'error' in
        canonicalizeChoices(plan, { ...hp, cantripIds: ['c1', 'c2'] }, owner)
    );
    assert.ok(
      'error' in canonicalizeChoices(plan, { ...hp, cantripIds: ['zz'] }, owner)
    );
    assert.ok(
      'choices' in
        canonicalizeChoices(plan, { ...hp, cantripIds: ['c2'] }, owner)
    );
  });
}

// ── Características com escolha ──────────────────────────

async function featureChoices() {
  const closed = {
    feature: 'armeiro',
    name: 'Armeiro',
    description: '',
    label: 'Arma inicial',
    options: ['Pistola de aprendiz', 'Rifle de aprendiz'],
    freeText: false,
  };
  const open = { ...closed, options: ['Pistola'], freeText: true };
  const hp = { hp: { mode: 'fixed' } };
  const pick = (value: unknown) => ({
    ...hp,
    featurePicks: [{ feature: 'armeiro', value }],
  });

  await test('escolha de característica: lista fechada recusa valor fora dela', () => {
    assert.equal(
      normalizeFeaturePick(closed, ' Rifle de aprendiz '),
      'Rifle de aprendiz'
    );
    assert.equal(normalizeFeaturePick(closed, 'Canhão'), null);
    assert.equal(normalizeFeaturePick(closed, ''), null);
    assert.equal(normalizeFeaturePick(closed, 3), null);
  });
  await test('escolha de característica: com texto livre aceita texto até o limite', () => {
    assert.equal(
      normalizeFeaturePick(open, 'Qualquer rifle'),
      'Qualquer rifle'
    );
    assert.equal(normalizeFeaturePick(open, '   '), null);
    assert.equal(
      normalizeFeaturePick(open, 'x'.repeat(FREE_TEXT_MAX)),
      'x'.repeat(FREE_TEXT_MAX)
    );
    assert.equal(
      normalizeFeaturePick(open, 'x'.repeat(FREE_TEXT_MAX + 1)),
      null
    );
  });
  await test('selo: exige a escolha e a confere no servidor', () => {
    const plan = basePlan({ featurePicks: [closed] });
    assert.ok('error' in canonicalizeChoices(plan, hp, owner));
    assert.ok('error' in canonicalizeChoices(plan, pick('Canhão'), owner));
    const ok = canonicalizeChoices(plan, pick('Pistola de aprendiz'), owner);
    assert.ok('choices' in ok);
    assert.deepEqual(ok.choices.featurePicks, [
      { feature: 'armeiro', value: 'Pistola de aprendiz' },
    ]);
  });
  await test('selo: com texto livre aceita texto escrito à mão', () => {
    const plan = basePlan({ featurePicks: [open] });
    assert.ok(
      'choices' in canonicalizeChoices(plan, pick('Qualquer rifle'), owner)
    );
    assert.ok('error' in canonicalizeChoices(plan, pick(''), owner));
  });
  await test('selo: recusa escolha que o nível não pede ou repetida', () => {
    assert.ok(
      'error' in canonicalizeChoices(basePlan(), pick('Pistola'), owner)
    );
    const plan = basePlan({ featurePicks: [closed] });
    assert.ok(
      'error' in
        canonicalizeChoices(
          plan,
          {
            ...hp,
            featurePicks: [
              { feature: 'armeiro', value: 'Pistola de aprendiz' },
              { feature: 'armeiro', value: 'Rifle de aprendiz' },
            ],
          },
          owner
        )
    );
  });
}

async function branchChoices() {
  console.log('Ramo: habilidade de arquétipo ou talento');
  const hp = { mode: 'fixed' };
  const branchPlan = (
    over: Partial<NonNullable<ILevelPlan['branch']>> = {},
    plan: Partial<ILevelPlan> = {}
  ) =>
    basePlan({
      talentOptions: [talent('a'), talent('b', true)],
      branch: {
        text: 'Habilidade de Arquétipo ou Talento',
        talentScope: 'any',
        archetype: {
          ok: true,
          slug: 'mestre',
          name: 'Mestre',
          features: [
            { name: 'Golpe', description: '' },
            { name: 'Defesa', description: '' },
          ],
        },
        ...over,
      },
      ...plan,
    });
  const ok = (r: unknown) =>
    assert.ok('choices' in (r as object), JSON.stringify(r));
  const no = (r: unknown) =>
    assert.ok('error' in (r as object), JSON.stringify(r));

  await test('ramo faltando ou inválido é recusado', () => {
    const plan = branchPlan();
    no(canonicalizeChoices(plan, { hp }, owner));
    no(canonicalizeChoices(plan, { hp, branch: { use: 'x' } }, owner));
    no(canonicalizeChoices(plan, { hp, branch: 'archetype' }, owner));
  });
  await test('ramo arquétipo: habilidade do pool entra no selo', () => {
    const r = canonicalizeChoices(
      branchPlan(),
      { hp, branch: { use: 'archetype', feature: 'Golpe' } },
      owner
    );
    ok(r);
    assert.deepEqual((r as { choices: { branch: unknown } }).choices.branch, {
      use: 'archetype',
      feature: 'Golpe',
    });
  });
  await test('ramo arquétipo travado: recusa, até para a staff', () => {
    const plan = branchPlan({
      archetype: {
        ok: false,
        reason: 'Escolha o arquétipo primeiro (nível 3)',
        slug: null,
        name: '',
        features: [],
      },
    });
    const pick = { hp, branch: { use: 'archetype', feature: 'Golpe' } };
    no(canonicalizeChoices(plan, pick, owner));
    no(canonicalizeChoices(plan, pick, admin));
    ok(
      canonicalizeChoices(
        plan,
        { hp, branch: { use: 'talent', talentKey: 'a' } },
        owner
      )
    );
  });
  await test('habilidade fora do pool ou repetida na mesma escolha é recusada', () => {
    const plan = branchPlan();
    no(
      canonicalizeChoices(
        plan,
        { hp, branch: { use: 'archetype', feature: 'Outra' } },
        owner
      )
    );
    const withFeature = basePlan({
      ...branchPlan(),
      archetype: {
        pickSlug: false,
        currentSlug: 'mestre',
        archetypes: [
          {
            slug: 'mestre',
            name: 'Mestre',
            description: '',
            features: [{ name: 'Golpe', description: '' }],
          },
        ],
        featureSlots: 1,
        taken: [],
      },
    });
    no(
      canonicalizeChoices(
        withFeature,
        {
          hp,
          archetypeFeatures: ['Golpe'],
          branch: { use: 'archetype', feature: 'Golpe' },
        },
        owner
      )
    );
  });
  await test('escopo class recusa talento geral', () => {
    const plan = branchPlan(
      { talentScope: 'class' },
      {
        talentOptions: [
          talent('a'),
          { ...talent('g'), scope: 'general' as unknown as 'class' },
        ],
      }
    );
    ok(
      canonicalizeChoices(
        plan,
        { hp, branch: { use: 'talent', talentKey: 'a' } },
        owner
      )
    );
    no(
      canonicalizeChoices(
        plan,
        { hp, branch: { use: 'talent', talentKey: 'g' } },
        owner
      )
    );
  });
  await test('talento repetido contra a vaga da classe ou o marco (acumulável passa)', () => {
    const plan = branchPlan(
      {},
      {
        classTalentSlots: 1,
        milestone: { text: 'm' },
      }
    );
    const base = {
      hp,
      classTalentKeys: ['a'],
      milestone: { use: 'talent', talentKey: 'b' },
    };
    no(
      canonicalizeChoices(
        plan,
        { ...base, branch: { use: 'talent', talentKey: 'a' } },
        owner
      )
    );
    ok(
      canonicalizeChoices(
        plan,
        { ...base, branch: { use: 'talent', talentKey: 'b' } },
        owner
      )
    );
    const twice = {
      hp,
      classTalentKeys: ['b'],
      milestone: { use: 'talent', talentKey: 'a' },
    };
    no(
      canonicalizeChoices(
        plan,
        { ...twice, branch: { use: 'talent', talentKey: 'a' } },
        owner
      )
    );
    ok(
      canonicalizeChoices(
        plan,
        { ...twice, branch: { use: 'talent', talentKey: 'b' } },
        owner
      )
    );
  });
  await test('talento travado: a staff escolhe, a jogadora não', () => {
    const locked = { ...talent('a'), ok: false, missing: ['nível 9'] };
    const plan = branchPlan({}, { talentOptions: [locked] });
    const pick = { hp, branch: { use: 'talent', talentKey: 'a' } };
    no(canonicalizeChoices(plan, pick, owner));
    ok(canonicalizeChoices(plan, pick, admin));
  });
  await test('ramo em plano sem ramo é recusado; selo antigo segue válido', () => {
    no(
      canonicalizeChoices(
        basePlan(),
        { hp, branch: { use: 'talent', talentKey: 'a' } },
        owner
      )
    );
    const r = canonicalizeChoices(basePlan({ branch: null }), { hp }, owner);
    ok(r);
    assert.equal('branch' in (r as { choices: object }).choices, false);
  });
}

async function featureGatedCatalog() {
  console.log('Lista que exige habilidade de arquétipo');
  const hp = { mode: 'fixed' };
  const list = (
    requiresFeature?: string
  ): ILevelPlan['catalogPicks'][number] => ({
    slug: 'arvores',
    name: 'Árvores',
    description: '',
    need: 1,
    needStaff: 1,
    options: [
      { name: 'Raiz', description: '', requirement: '', ok: true, missing: [] },
    ],
    taken: [],
    ...(requiresFeature ? { requiresFeature } : {}),
  });
  const pick = { hp, catalogPicks: [{ catalog: 'arvores', item: 'Raiz' }] };
  const ok = (r: unknown) =>
    assert.ok('choices' in (r as object), JSON.stringify(r));
  const no = (r: unknown) =>
    assert.ok('error' in (r as object), JSON.stringify(r));
  const archPlan = (over: Partial<ILevelPlan> = {}) =>
    basePlan({
      catalogPicks: [list('Árvores de Talento')],
      archetype: {
        pickSlug: false,
        currentSlug: 'q',
        archetypes: [
          {
            slug: 'q',
            name: 'Q',
            description: '',
            features: [
              { name: 'Árvores de Talento', description: '' },
              { name: 'Outra', description: '' },
            ],
          },
        ],
        featureSlots: 1,
        taken: [],
      },
      ...over,
    });

  await test('sem a habilidade a lista é pulada: escolha de item é recusada', () => {
    const plan = archPlan();
    ok(canonicalizeChoices(plan, { hp, archetypeFeatures: ['Outra'] }, owner));
    no(
      canonicalizeChoices(
        plan,
        { ...pick, archetypeFeatures: ['Outra'] },
        owner
      )
    );
    no(
      canonicalizeChoices(
        plan,
        { ...pick, archetypeFeatures: ['Outra'] },
        admin
      )
    );
  });
  await test('habilidade escolhida no mesmo selo ativa a lista', () => {
    const plan = archPlan();
    ok(
      canonicalizeChoices(
        plan,
        { ...pick, archetypeFeatures: ['Árvores de Talento'] },
        owner
      )
    );
    no(
      canonicalizeChoices(
        plan,
        { hp, archetypeFeatures: ['Árvores de Talento'] },
        owner
      )
    );
  });
  await test('habilidade já possuída ativa a lista (comparada por featureKey)', () => {
    const plan = basePlan({
      catalogPicks: [list('Árvores de Talento')],
      archetypeFeaturesOwned: ['arvores de talento'],
    });
    ok(canonicalizeChoices(plan, pick, owner));
    no(canonicalizeChoices(plan, { hp }, owner));
  });
  await test('o ramo "habilidade de arquétipo" ativa a lista', () => {
    const branch = {
      text: 'Habilidade de Arquétipo ou Talento',
      talentScope: 'any' as const,
      archetype: {
        ok: true,
        slug: 'q',
        name: 'Q',
        features: [{ name: 'Árvores de Talento', description: '' }],
      },
    };
    const plan = basePlan({
      catalogPicks: [list('Árvores de Talento')],
      talentOptions: [talent('a')],
      branch,
    });
    ok(
      canonicalizeChoices(
        plan,
        {
          ...pick,
          branch: { use: 'archetype', feature: 'Árvores de Talento' },
        },
        owner
      )
    );
    no(
      canonicalizeChoices(
        plan,
        { hp, branch: { use: 'archetype', feature: 'Árvores de Talento' } },
        owner
      )
    );
    // Escolher o talento no ramo não ativa a lista.
    ok(
      canonicalizeChoices(
        plan,
        { hp, branch: { use: 'talent', talentKey: 'a' } },
        owner
      )
    );
    no(
      canonicalizeChoices(
        plan,
        { ...pick, branch: { use: 'talent', talentKey: 'a' } },
        owner
      )
    );
  });
  await test('lista sem requiresFeature continua igual', () => {
    const plan = basePlan({ catalogPicks: [list()] });
    ok(canonicalizeChoices(plan, pick, owner));
    no(canonicalizeChoices(plan, { hp }, owner));
  });
}

async function orTalentCatalog() {
  console.log('Lista que aceita um talento na vaga');
  const hp = { mode: 'fixed' };
  const list = (
    over: Partial<ILevelPlan['catalogPicks'][number]> = {}
  ): ILevelPlan['catalogPicks'][number] => ({
    slug: 'arcanas',
    name: 'Arcanas',
    description: '',
    need: 2,
    needStaff: 2,
    options: ['Raiz', 'Galho'].map((name) => ({
      name,
      description: '',
      requirement: '',
      ok: true,
      missing: [],
    })),
    taken: [],
    orTalent: 'class',
    ...over,
  });
  const locked = {
    ...talent('trava'),
    ok: false,
    missing: ['Cavaleiro 12'],
  };
  const geral = { ...talent('geral'), scope: 'general' as const };
  const mk = (over: Partial<ILevelPlan> = {}) =>
    basePlan({
      catalogPicks: [list()],
      talentOptions: [talent('a'), talent('b'), locked, geral],
      ...over,
    });
  const item = (i: string, catalog = 'arcanas') => ({ catalog, item: i });
  const tal = (k: string, catalog = 'arcanas') => ({ catalog, talentKey: k });
  const ok = (r: unknown) =>
    assert.ok('choices' in (r as object), JSON.stringify(r));
  const no = (r: unknown) =>
    assert.ok('error' in (r as object), JSON.stringify(r));

  await test('cada vaga: um item OU um talento; a soma é o need', () => {
    const plan = mk();
    ok(
      canonicalizeChoices(
        plan,
        { hp, catalogPicks: [item('Raiz'), item('Galho')] },
        owner
      )
    );
    ok(
      canonicalizeChoices(
        plan,
        { hp, catalogPicks: [item('Raiz')], catalogTalents: [tal('a')] },
        owner
      )
    );
    const r = canonicalizeChoices(
      plan,
      { hp, catalogTalents: [tal('a'), tal('b')] },
      owner
    ) as { choices: { catalogTalents: unknown; catalogPicks?: unknown } };
    assert.deepEqual(r.choices.catalogTalents, [tal('a'), tal('b')]);
    assert.equal(r.choices.catalogPicks, undefined);
    no(canonicalizeChoices(plan, { hp, catalogTalents: [tal('a')] }, owner));
    no(
      canonicalizeChoices(
        plan,
        {
          hp,
          catalogPicks: [item('Raiz')],
          catalogTalents: [tal('a'), tal('b')],
        },
        owner
      )
    );
  });
  await test('talento travado, geral (scope class) ou inexistente: recusado', () => {
    const plan = mk();
    const base = { hp, catalogPicks: [item('Raiz')] };
    no(
      canonicalizeChoices(
        plan,
        { ...base, catalogTalents: [tal('trava')] },
        owner
      )
    );
    no(
      canonicalizeChoices(
        plan,
        { ...base, catalogTalents: [tal('geral')] },
        owner
      )
    );
    no(
      canonicalizeChoices(plan, { ...base, catalogTalents: [tal('zz')] }, owner)
    );
  });
  await test('talento travado: a staff pode; "any" aceita o geral', () => {
    ok(
      canonicalizeChoices(
        mk(),
        { hp, catalogPicks: [item('Raiz')], catalogTalents: [tal('trava')] },
        admin
      )
    );
    ok(
      canonicalizeChoices(
        mk({ catalogPicks: [list({ orTalent: 'any' })] }),
        { hp, catalogPicks: [item('Raiz')], catalogTalents: [tal('geral')] },
        owner
      )
    );
  });
  await test('repetição: talento da lista não repete classKeys, marco, ramo nem outra lista', () => {
    const one = { catalogPicks: [item('Raiz')] };
    const classPlan = mk({ classTalentSlots: 1 });
    ok(
      canonicalizeChoices(
        classPlan,
        { hp, classTalentKeys: ['b'], ...one, catalogTalents: [tal('a')] },
        owner
      )
    );
    no(
      canonicalizeChoices(
        classPlan,
        { hp, classTalentKeys: ['a'], ...one, catalogTalents: [tal('a')] },
        owner
      )
    );
    no(
      canonicalizeChoices(
        mk({ milestone: { text: 'm' } }),
        {
          hp,
          milestone: { use: 'talent', talentKey: 'a' },
          ...one,
          catalogTalents: [tal('a')],
        },
        owner
      )
    );
    no(
      canonicalizeChoices(
        mk({
          branch: {
            text: 'x',
            talentScope: 'any',
            archetype: { ok: false, slug: null, name: '', features: [] },
          },
        }),
        {
          hp,
          branch: { use: 'talent', talentKey: 'a' },
          ...one,
          catalogTalents: [tal('a')],
        },
        owner
      )
    );
    const two = mk({
      catalogPicks: [
        list({ need: 1, needStaff: 1 }),
        list({ slug: 'outra', name: 'Outra', need: 1, needStaff: 1 }),
      ],
    });
    ok(
      canonicalizeChoices(
        two,
        { hp, catalogTalents: [tal('a'), tal('b', 'outra')] },
        owner
      )
    );
    no(
      canonicalizeChoices(
        two,
        { hp, catalogTalents: [tal('a'), tal('a', 'outra')] },
        owner
      )
    );
    const stack = mk({
      talentOptions: [talent('s', true)],
      catalogPicks: [
        list({ need: 1, needStaff: 1 }),
        list({ slug: 'outra', name: 'Outra', need: 1, needStaff: 1 }),
      ],
    });
    ok(
      canonicalizeChoices(
        stack,
        { hp, catalogTalents: [tal('s'), tal('s', 'outra')] },
        owner
      )
    );
  });
  await test('catalogTalents em lista sem orTalent ou inativa: recusado', () => {
    const plain = mk({ catalogPicks: [list({ orTalent: undefined })] });
    no(
      canonicalizeChoices(
        plain,
        {
          hp,
          catalogPicks: [item('Raiz')],
          catalogTalents: [tal('a')],
        },
        owner
      )
    );
    const gated = mk({
      catalogPicks: [list({ requiresArchetype: 'outro' })],
    });
    no(canonicalizeChoices(gated, { hp, catalogTalents: [tal('a')] }, owner));
  });
  await test('selo antigo (sem catalogTalents) continua válido', () => {
    const plan = mk({ catalogPicks: [list()] });
    ok(
      canonicalizeChoices(
        plan,
        { hp, catalogPicks: [item('Raiz'), item('Galho')] },
        owner
      )
    );
  });
}

(async () => {
  await pure();
  await canonical();
  await featureChoices();
  await branchChoices();
  await featureGatedCatalog();
  await orTalentCatalog();
  console.log(`${passed} testes`);
  process.exit(process.exitCode ?? 0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});
