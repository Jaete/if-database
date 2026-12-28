/**
 * The tabular class layout (labelled base headings, one table row per ability
 * or technique): `npx tsx __tests__/classTabular.test.ts`. Pure, over the real
 * gunner document and overlay; asserts structure, not rule wording.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { IKitStartingGrant } from '../db/classes/classKit.d';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import { classifyActivation } from '../lib/classDoc/activation';
import { sheetProficiencies } from '../lib/classRules/proficiencies';
import { viewFromKit } from '../lib/classView/fromKit';
import { publishedKit } from '../lib/classPublish';
import { computeWeaponLine } from '../lib/combatMath';
import { grantOptions, type IKitItem } from '../lib/creationKit';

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

const dir = path.join(__dirname, '..', 'novas-classes');
const read = (file: string) => fs.readFileSync(path.join(dir, file), 'utf8');
const overlay = JSON.parse(read('atirador.overlay.json')) as IClassOverlay;
const source = read(overlay.document!);
const result = buildClassDoc(source, overlay);
const kit = result.kit!;
const power = (ref: string) => kit.powers.find((p) => p.ref === ref)!;
const errorsOf = (text: string) =>
  buildClassDoc(text, overlay).issues.filter((i) => i.level === 'error');

console.log('\nLayout em tabelas');

test('the real document imports clean, with every ability classified', () => {
  assert.deepEqual(result.issues, []);
  assert.deepEqual(result.unclassified, []);
  assert.deepEqual(result.limitHints, []);
  assert.deepEqual(result.review, []);
  for (const [key, expected] of Object.entries(overlay.expected!)) {
    assert.equal(result.counts[key], expected, key);
  }
});

test('every ability keeps its editorial id, level and archetype', () => {
  assert.ok(kit.powers.every((p) => p.ref && p.level && p.description));
  for (const p of kit.powers) {
    const archetyped = p.origin === 'archetype' || p.origin === 'exclusive';
    assert.equal(!!p.archetypeId, archetyped, p.ref);
  }
});

test('the labelled line of a base ability is read into fields', () => {
  const reload = power('ATI-B03');
  assert.deepEqual(reload.activations, [{ kind: 'bonus' }]);
  assert.deepEqual(reload.costs, [{ text: '1 PC', resource: 'pc', amount: 1 }]);
  assert.deepEqual(reload.limits, [{ max: 1, per: 'own-turn' }]);
  assert.ok(!reload.description.includes('Ativação:'));
});

test('costs: PC and MP keep their pool, free parts are zero', () => {
  const pools = (ref: string) => power(ref).costs.map((c) => c.resource);
  assert.deepEqual(pools('ATI-A04-N03'), ['pm']);
  assert.equal(pools('ATI-A10-N03')[0], 'pc');
  assert.equal(power('ATI-B05').costs[0].amount, 0);
});

test('a subsection goes into the description of its ability', () => {
  for (const [ref, rows] of [
    ['ATI-A04-N10', 15],
    ['ATI-A08-N03', 4],
    ['ATI-A11-N03', 7],
    ['ATI-A16-N03', 5],
  ] as const) {
    assert.equal(power(ref).tables?.[0].rows.length, rows, ref);
    assert.ok(power(ref).description.includes('[[tabela:0]]'), ref);
  }
});

test('a subsection with no ability to hold it fails the import', () => {
  const orphan = source.replace(
    /\n### 01\/16 — .+\n/,
    (heading) => `${heading}\n#### Nada a ver\n\nTexto.\n\n`
  );
  assert.ok(errorsOf(orphan).some((i) => i.message.includes('Subseção')));
});

test('an unknown column is reported, never dropped', () => {
  const changed = source.replace('| Gatilho / janela |', '| Novidade |');
  assert.ok(errorsOf(changed).some((i) => i.message.includes('Colunas')));
});

test('activation labels of this layout', () => {
  assert.deepEqual(
    classifyActivation('Ativação Condicional integrada à Movimentação'),
    { activations: [{ kind: 'conditional' }] }
  );
  assert.deepEqual(
    classifyActivation('Ação Combinada (Padrão + Movimentação)'),
    {
      activations: [{ kind: 'combined', resources: ['standard', 'movement'] }],
    }
  );
  assert.ok(
    'reason' in
      classifyActivation('Ativação Condicional integrada ao tiro ou Reação')
  );
});

test('a reader gets no editorial id nor administrative note', () => {
  const view = viewFromKit(publishedKit(kit), {
    isStaff: false,
    selectable: true,
  })!;
  const text = JSON.stringify(view);
  assert.doesNotMatch(text, /ATI-|Jaete|não publicar|Apêndice/i);
  assert.doesNotMatch(
    text,
    /\bpendente|validação futura|se aprovad|ainda não (?:cadastrad|definid)|precisa de especificação|registrar o preparador/i
  );
});

// ── Weapons ──────────────────────────────────────────────

/** Firearms of the item catalog, read on 2026-12-27. */
const FIREARMS: [string, boolean][] = [
  ['Pistola Antiga', false],
  ['Pistola Moderna de Ferro', false],
  ['Espingarda', false],
  ['Fuzil', true],
  ['Mosquete', true],
  ['Rifle de Precisão', true],
];
const propertiesOf = (heavy: boolean) => [
  ...(heavy ? ['Pesada'] : []),
  'Munição',
];

test('the starting weapon is a firearm that is not Heavy', () => {
  const items: IKitItem[] = FIREARMS.map(([name, heavy]) => ({
    itemId: name,
    name,
    kind: 'weapon',
    category: 'armas-de-fogo',
    categoryName: 'Armas de Fogo',
    tier: 'F',
    twoHanded: false,
    icon: null,
    training: 'Exótica',
    properties: propertiesOf(heavy),
  }));
  const main = kit.creation!.equipment.grants.find((g) => g.id === 'main')!;
  assert.deepEqual(
    grantOptions(main, items).map((i) => i.name),
    FIREARMS.filter(([, heavy]) => !heavy).map(([name]) => name)
  );
});

const proficientWith = (archetype: string | null, level = 3) => {
  const grants = sheetProficiencies(kit, {
    level,
    race: {},
    ...(archetype
      ? { archetype: { id: archetype, chosenAtLevel: level } }
      : {}),
    techniques: [],
    choices: [],
  }).flatMap((g) => g.weapons ?? []);
  return FIREARMS.filter(([name, heavy]) => {
    const copy = {
      refine: 0,
      snapshot: {
        name,
        categoryKey: 't17:armas-de-fogo',
        categoryName: 'Armas de Fogo',
        tier: 'F',
        properties: propertiesOf(heavy),
        effects: [],
        namedEffects: [],
        weapon: {
          damage: { die: null, fixed: 8, abilities: [], bonus: 0 },
          range: null,
          modes: null,
        },
      },
    } as unknown as Parameters<typeof computeWeaponLine>[0];
    return computeWeaponLine(copy, {
      mods: {},
      proficiencyBonus: 2,
      offhandEmpty: true,
      weaponProficiencies: kit.info.find(
        (i) => i.label === 'Proficiências em armas'
      )!.value,
      weaponGrants: grants,
    })!.attack.proficient;
  }).map(([name]) => name);
};

test('a Heavy firearm needs the express grant of an archetype', () => {
  const light = ['Pistola Antiga', 'Pistola Moderna de Ferro', 'Espingarda'];
  assert.deepEqual(proficientWith(null), light);
  assert.deepEqual(proficientWith('franco-atirador'), light);
  assert.deepEqual(proficientWith('soldado-de-infantaria'), [
    ...light,
    'Fuzil',
  ]);
  assert.deepEqual(proficientWith('soldado-de-infantaria', 2), light);
});

// ── Silent losses ────────────────────────────────────────

const rejects = (changed: string, message: RegExp) => {
  assert.notEqual(changed, source, 'the change did not apply');
  assert.ok(
    errorsOf(changed).some((i) => message.test(i.message)),
    String(message)
  );
};

test('a missing optional column is reported', () => {
  const lines = source.split('\n');
  const start = lines.findIndex((l) => l.startsWith('| ID |'));
  const at = lines[start].split('|').indexOf(' Custo ');
  for (let i = start; lines[i].startsWith('|'); i++) {
    lines[i] = lines[i]
      .split('|')
      .filter((_, column) => column !== at)
      .join('|');
  }
  rejects(lines.join('\n'), /Colunas ausentes: custo/);
});

test('a profile with the wrong values is reported', () => {
  for (const row of ['| 4 | 2 | 4 | 5 |', '| 4 | 2 | 4 | 5 | 9 |']) {
    rejects(source.replace('| 4 | 2 | 4 | 5 | 1 |', row), /Perfil inválido/);
  }
});

test('a malformed heading or label is reported', () => {
  rejects(
    source.replace('### ATI-B03 —', '### ATI-B03 -'),
    /Título de habilidade-base/
  );
  rejects(source.replace('### 02/16 —', '### 02/16 -'), /Título de arquétipo/);
  rejects(source.replace('**Custo:** 1 PC.', 'Custo: 1 PC.'), /sem negrito/);
  rejects(source.replace('**Custo:** 1 PC.', 'custo: 1 PC.'), /sem negrito/);
  rejects(
    source.replace('**Custo:** 1 PC.', '**Custo:** 1 PC. **Custo:** 2 PC.'),
    /Rótulo repetido/
  );
  rejects(
    source.replace('Especialidades:', 'Especialidade:'),
    /sem a linha "Especialidades/
  );
});

test('a subsection that could belong to two abilities is reported', () => {
  const changed = source.replace(
    '| ATI-A04-N06 | 6 | Selo de Ressonância |',
    '| ATI-A04-N06 | 6 | Infusão |'
  );
  rejects(changed, /mais de uma habilidade/);
});

test('discarded subtitles are listed with a reason', () => {
  const skipped = result.ignored.filter((l) => /subtítulo/.test(l.reason));
  assert.ok(skipped.some((l) => l.text.includes('Mira e preparação')));
});

// ── Costs ────────────────────────────────────────────────

test('a fixed price has an amount, a variable one stays as text', () => {
  const costs = (ref: string) =>
    power(ref).costs.map((c) => [c.resource, c.amount]);
  assert.deepEqual(costs('ATI-A09-N20'), [
    ['pc', 8],
    [undefined, undefined],
  ]);
  for (const [ref, amount] of [
    ['ATI-A02-N06', 2],
    ['ATI-A07-N20', 6],
    ['ATI-A09-N10', 2],
    ['ATI-A11-N10', 3],
    ['ATI-T72', 3],
  ] as const) {
    assert.deepEqual(costs(ref)[0], ['pc', amount], ref);
  }
  for (const ref of ['ATI-B08', 'ATI-A03-N10', 'ATI-A04-N03', 'ATI-A04-N10']) {
    assert.equal(power(ref).costs[0].amount, undefined, ref);
  }
});

// ── Catalog categories ───────────────────────────────────

/** Weapon and armor categories of the item catalog, read on 2026-12-27. */
const CATALOG = new Set(
  [
    'adagas-e-facas armas-de-pugilismo arcos macas-e-martelos bestas',
    'armas-de-arremesso armas-especiais-e-hibridas espadas machados',
    'lancas-e-armas-de-haste chicotes armas-de-fogo foices-e-sickles',
    'manguais-e-armas-articuladas armaduras-pesadas capas-e-mantos',
    'elmos-e-protecoes-de-cabeca calcas-grevas-e-protecoes-de-pernas',
    'vestimentas-e-robes armaduras-leves armaduras-medias botas-e-calcados',
  ]
    .join(' ')
    .split(' ')
);

test('the overlays only ask for categories the catalog has', () => {
  const unknown = [
    'guerreiro',
    'cavaleiro',
    'espadachim',
    'monge',
    'atirador',
    'arqueiro',
  ].flatMap((slug) => {
    const data = JSON.parse(read(`${slug}.overlay.json`)) as IClassOverlay;
    const asked = [
      ...(data.creation?.equipment.grants ?? []).flatMap(
        (g: IKitStartingGrant) => g.from.flatMap((f) => f.categories ?? [])
      ),
      ...(data.archetypeProficiencies ?? []).flatMap((p) => [
        ...(p.weapons?.categories ?? []),
        ...(p.weapons?.named?.categories ?? []),
      ]),
      ...(data.combat?.martialArts?.categories ?? []),
      ...(data.combat?.restrictedWeapons?.categories ?? []),
      ...(data.combat?.weaponProficiency?.clauses.flatMap(
        (c) => c.categories ?? []
      ) ?? []),
    ];
    return asked
      .filter((category) => !CATALOG.has(category))
      .map((category) => `${slug}: ${category}`);
  });
  assert.deepEqual(unknown, []);
});

console.log(`\n${passed} testes passaram.`);
