/**
 * The class read contract, pure: `npm run test:class-view`. Made-up classes
 * only; no real rule text belongs in the repository.
 */
import assert from 'node:assert/strict';
import type { IClassKit } from '../db/classes/classKit.d';
import {
  closedClassMessage,
  publicClass,
  selectClassView,
  viewFromClass,
  viewFromKit,
  type IClassViewSource,
  type IStoredClass,
} from '../lib/classView';
import {
  costKindOf,
  groupsByKind,
  repertoireOf,
} from '../lib/classView/screen';
import { spellListOf } from '../lib/classView/spells';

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

const power = (
  id: string,
  ref: string,
  extra: Partial<IClassKit['powers'][number]> = {}
): IClassKit['powers'][number] => ({
  id,
  ref,
  name: `Nome ${id}`,
  origin: 'archetype',
  archetypeId: 'tecelao',
  tags: [],
  costs: [],
  description: 'Texto.',
  status: 'draft',
  pending: [],
  ...extra,
});

const archetype = (
  id: string,
  extra: Partial<IClassKit['archetypes'][number]> = {}
): IClassKit['archetypes'][number] => ({
  id,
  index: '01',
  name: `Arquétipo ${id}`,
  roles: [],
  description: ['Descrição.'],
  profile: null,
  requires: [],
  notes: ['SEGREDO nota'],
  status: 'draft',
  pending: ['SEGREDO pendência'],
  ...extra,
});

const kit: IClassKit = {
  slug: 'bordadeiro',
  name: 'Bordadeiro',
  status: 'draft',
  docVersion: 'SEGREDO-0.1',
  roles: ['Suporte'],
  description: ['Apresentação (P2).'],
  info: [
    { label: 'Atributos', value: 'DES', pending: [] },
    { label: 'Proficiências', value: 'SEGREDO a ver P9', pending: ['x'] },
    { label: 'Recursos', value: 'Linha', pending: [] },
  ],
  progression: [
    {
      level: 1,
      techniquePicks: 2,
      archetypeMilestone: false,
      abilityScorePoints: 0,
      generalTalents: 0,
      baseAbilities: 'SEGREDO a conferir',
      status: 'pending',
      pending: ['SEGREDO nível'],
    },
  ],
  stances: [
    { id: 'firme', name: 'Firme', summary: 'R.', status: 'draft', pending: [] },
  ],
  stanceSwitch: { text: 'Uma ação. Regras: conferir P1–P2.' },
  sharedRules: ['Regra.'],
  fragments: [{ ref: 'P3', text: 'SEGREDO fragmento' }],
  archetypes: [
    archetype('tecelao'),
    archetype('reserva', {
      index: '07',
      name: 'SEGREDO vaga',
      status: 'reserved',
    }),
  ],
  powers: [
    power('ponto', 'P10', { description: 'Amplia P11 (P11).' }),
    power('no', 'P11', { improves: ['ponto'] }),
    power('oculta', 'P12', { archetypeId: 'reserva', name: 'SEGREDO poder' }),
    power('geral', 'P13', { origin: 'general', archetypeId: undefined }),
    power('propria', 'P14', { origin: 'exclusive' }),
  ],
  choiceSets: [],
  resources: [],
  notes: [{ section: 's', text: 'SEGREDO editorial' }],
};

const published: IClassKit = { ...kit, status: 'published' };
const assertClean = (value: unknown) => {
  const json = JSON.stringify(value);
  assert.doesNotMatch(json, /SEGREDO/);
  assert.doesNotMatch(json, /\bP\d+\b/);
  assert.doesNotMatch(
    json,
    /"(staff|status|pending|pendings|ref|reserved)":(?!"(open|closed|restricted)")/
  );
};

const old: IClassViewSource = {
  name: 'Tintureiro',
  slug: 'tintureiro',
  roles: ['dps'],
  talentLevels: [2],
  features: [{ name: 'Mão Rápida', level: 1, description: 'Texto.' }],
  levels: [
    {
      level: 1,
      grants: [{ options: [{ name: 'Mao rapida' }, { name: 'Outra' }] }],
      spellSlots: [2],
      columns: { Tintas: '3' },
    },
    { level: 3, grants: [{ options: [{ name: 'Arquétipo' }] }] },
    { level: 4, abilityScoreIncrease: '+2 em atributo ou um Talento' },
  ],
  archetypes: [{ name: 'Azul', slug: 'azul', features: [] }],
  talents: [{ name: 'Fixador', requirement: 'Mão Rápida' }],
  catalogs: [{ name: 'Cores', slug: 'cores', items: [{ name: 'Anil' }] }],
};

test('edition 1: levels, lists, talents and magic columns', () => {
  const view = viewFromClass(old);
  assert.equal(view.edition, 1);
  assert.deepEqual(view.header.roles, ['DPS']);
  assert.equal(view.header.selectable, true);
  assert.equal(view.progression[0].gains[0].options[0].powerId, 'mao-rapida');
  assert.deepEqual(view.progression[0].magic, { spellSlots: [2] });
  assert.deepEqual(view.progression[0].columns, { Tintas: '3' });
  assert.equal(view.progression[1].archetypeMilestone, true);
  assert.equal(view.progression[2].abilityScorePoints, 2);
  assert.equal(view.progression[2].abilityScoreOrTalent, true);
  assert.equal(view.progression[2].talents.general, 1);
  assert.equal(view.talents[0].requirements.length, 1);
  assert.equal(view.lists[0].items[0].id, 'anil');
  assert.deepEqual(view.stances, []);
  assert.equal(view.archetypes[0].profile, null);
});

test('edition 1: closed class', () => {
  const view = viewFromClass({ ...old, selectable: false });
  assert.equal(view.header.unavailableReason, 'em reformulação');
  assert.equal(view.archetypes[0].eligibility.status, 'closed');
});

test('an unpublished kit is nothing to readers', () => {
  assert.equal(viewFromKit(kit, { isStaff: false, selectable: false }), null);
  const stored: IStoredClass = { ...old, edition: 2, kit };
  assert.equal(selectClassView(stored, { isStaff: false }), null);
  assert.equal(selectClassView(null, { isStaff: false }), null);
  assert.equal(selectClassView(null, { isStaff: true }), null);
});

test('staff sees the editorial trail of the class', () => {
  const stored: IStoredClass = { ...old, edition: 2, selectable: false, kit };
  const view = selectClassView(stored, { isStaff: true })!;
  assert.deepEqual(
    view.staff?.pendings.map((p) => p.target),
    ['classe', 'nivel:1', 'archetype:tecelao', 'archetype:reserva']
  );
  assert.equal(view.archetypes.length, 2);
  assert.equal(view.archetypes[1].reserved, true);
  assert.equal(view.archetypes[0].abilities[0].staff?.ref, 'P10');
  assert.equal(view.header.selectable, false);
  assert.equal(view.techniques[0].kind, 'technique');
  assert.equal(view.archetypes[0].techniques[0].id, 'propria');
});

test('a published kit leaks nothing staff only', () => {
  const stored: IStoredClass = {
    ...old,
    edition: 2,
    supersededBy: 'SEGREDO',
    kit: published,
  };
  const view = selectClassView(stored, { isStaff: false })!;
  assertClean(view);
  assert.deepEqual(
    view.archetypes.map((a) => a.id),
    ['tecelao']
  );
  assert.equal(view.progression[0].summary, undefined);
  assert.equal(view.header.proficiencies.length, 0);
  assert.equal(view.header.attributes, 'DES');
  assert.equal(view.archetypes[0].abilities[0].description, 'Amplia Nome no.');
  assert.equal(view.stanceSwitch?.text, 'Uma ação.');
});

test('raw documents: hidden or without the kit', () => {
  const hidden = { ...old, edition: 2, kit };
  assert.equal(publicClass(hidden, false), null);
  assert.equal(publicClass(hidden, true), hidden);
  const open = publicClass({ ...hidden, kit: published }, false)!;
  assert.equal('kit' in open, false);
  assert.equal(publicClass(old, false)?.name, 'Tintureiro');
});

test('closed for new sheets', () => {
  assert.equal(closedClassMessage(old), null);
  assert.match(
    closedClassMessage({ ...old, selectable: false })!,
    /Tintureiro está em reformulação/
  );
  assert.ok(closedClassMessage({ ...old, edition: 2 }));
});

test('a price that opens with zero is free', () => {
  const free = [
    '0 PC, ao declarar',
    '0 PV; vantagem',
    '0 adicional',
    '0 adicional.',
  ];
  for (const cost of free) assert.equal(costKindOf(cost), 'zero', cost);
  assert.equal(costKindOf('0 adicional; 2 PC por alvo'), 'pc');
  assert.equal(costKindOf('0 adicional; munição normal'), 'outro');
  assert.equal(costKindOf('10% PV máximos'), 'outro');
  assert.equal(costKindOf('2 PC'), 'pc');
});

test('the resource only goes with an actual energy die', () => {
  const header = (energyDie: string) =>
    viewFromKit(
      { ...kit, energyDie, resourceLabel: 'PV' },
      { isStaff: true, selectable: true }
    )!.header.energy;
  assert.deepEqual(header('d8 (Chi)'), { die: 'd8 (Chi)', resource: 'PV' });
  assert.deepEqual(header('Nenhum concedido pela classe'), {
    die: 'Nenhum concedido pela classe',
  });
});

test('class spells become a list by circle, with the level each opens', () => {
  const casting = {
    circles: [
      { fromLevel: 1, maxCircle: 1 },
      { fromLevel: 5, maxCircle: 2 },
    ],
  };
  const spells = [
    { _id: 'c', name: 'Zunido', slug: 'zunido', circle: 1 },
    { _id: 'd', name: 'Véu', slug: 'veu', circle: 3 },
    { _id: 'b', name: 'Água', slug: 'agua', circle: 1, summary: 'Molha.' },
    { _id: 'a', name: 'Faísca', slug: 'faisca', circle: 0 },
  ];
  const list = spellListOf(spells, casting)!;
  assert.equal(list.linked, true);
  assert.deepEqual(
    list.items.map((i) => [i.spell, i.group, i.level]),
    [
      ['faisca', 'Truques', 1],
      ['agua', '1º Círculo', 1],
      ['zunido', '1º Círculo', 1],
      ['veu', '3º Círculo', undefined],
    ]
  );
  assert.equal(list.items[1].summary, 'Molha.');
  assert.equal(spellListOf(spells)!.items[0].level, undefined);
  assert.equal(spellListOf([], casting), null);

  const view = viewFromKit(kit, { isStaff: true, selectable: true })!;
  view.lists.push(list);
  const groups = groupsByKind(repertoireOf(view));
  assert.equal(groups.at(-1)!.title, 'Magias');
  assert.equal(groups.at(-1)!.items.length, 4);
  assert.ok(groups.slice(0, -1).every((g) => g.items.every((i) => !i.linked)));
});

console.log(`\n${passed} testes passaram.`);
