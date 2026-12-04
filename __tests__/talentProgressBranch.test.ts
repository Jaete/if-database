/** talentProgress com a vaga "arquétipo ou talento". `npm run test:branchpanel`. */
import assert from 'node:assert/strict';
import type { ICitizenTalent, ITalentSlots } from '../db/citizens/citizen.d';
import { talentProgress } from '../components/PlayerSheet/sheetData';

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const slots = (over: Partial<ITalentSlots>): ITalentSlots =>
  ({ className: 'X', general: [], classOnly: [], ...over }) as ITalentSlots;
const talent = (level: number, scope: 'general' | 'class'): ICitizenTalent =>
  ({ key: `t${level}${scope}`, name: 'T', level, scope }) as ICitizenTalent;
const stateAt = (p: ReturnType<typeof talentProgress>, level: number) =>
  p.nodes.find((n) => n.level === level)?.state;

test('ramo sem registro fica a decidir e fora de reached', () => {
  const p = talentProgress(
    slots({ branch: [{ level: 5, scope: 'any' }] }),
    [],
    7
  );
  assert.equal(stateAt(p, 5), 'undecided');
  assert.equal(p.reached, 0);
});

test('ramo futuro continua futuro', () => {
  const p = talentProgress(
    slots({ branch: [{ level: 9, scope: 'any' }] }),
    [],
    7
  );
  assert.equal(stateAt(p, 9), 'future');
});

test('registro talento abre a vaga; arquétipo não conta', () => {
  const s = slots({
    branch: [
      { level: 3, scope: 'any' },
      { level: 5, scope: 'any' },
    ],
  });
  const p = talentProgress(
    s,
    [],
    7,
    [],
    [
      { level: 3, use: 'talent' },
      { level: 5, use: 'archetype' },
    ]
  );
  assert.equal(stateAt(p, 3), 'open');
  assert.equal(stateAt(p, 5), 'archetype');
  assert.equal(p.reached, 1);
});

test('talento no nível de ramo sem registro infere talento', () => {
  const p = talentProgress(
    slots({ branch: [{ level: 5, scope: 'any' }] }),
    [talent(5, 'general')],
    7
  );
  assert.equal(stateAt(p, 5), 'used');
  assert.equal(p.reached, 1);
  assert.equal(p.over, false);
});

test('ramo de escopo class recusa talento geral', () => {
  const p = talentProgress(
    slots({ branch: [{ level: 5, scope: 'class' }] }),
    [talent(5, 'general')],
    7,
    [],
    [{ level: 5, use: 'talent' }]
  );
  assert.equal(stateAt(p, 5), 'open');
  assert.equal(p.nodes[0].talent, undefined);
});

test('paladino L15: vaga da classe e ramo no mesmo nível', () => {
  const s = slots({ classOnly: [15], branch: [{ level: 15, scope: 'any' }] });
  const p = talentProgress(s, [talent(15, 'class'), talent(15, 'general')], 15);
  assert.deepEqual(
    p.nodes.map((n) => [n.kind, n.state]),
    [
      ['class', 'used'],
      ['branch', 'used'],
    ]
  );
});

test('geral prefere a vaga geral ao ramo', () => {
  const s = slots({ general: [4], branch: [{ level: 4, scope: 'any' }] });
  const p = talentProgress(s, [talent(4, 'general')], 4);
  assert.equal(p.nodes[0].state, 'used');
  assert.equal(p.nodes[1].state, 'undecided');
});

test('arquétipo não consome talento', () => {
  const p = talentProgress(
    slots({ branch: [{ level: 5, scope: 'any' }] }),
    [talent(5, 'general')],
    7,
    [],
    [{ level: 5, use: 'archetype' }]
  );
  assert.equal(stateAt(p, 5), 'archetype');
  assert.equal(p.over, true);
});

const fromList = (level: number): ICitizenTalent =>
  ({
    key: `lista${level}`,
    name: 'L',
    level,
    scope: 'class',
    source: 'list',
  }) as ICitizenTalent;

test('talento de lista não ocupa o nó de classe nem liga over', () => {
  const p = talentProgress(slots({ classOnly: [10] }), [fromList(10)], 10);
  assert.equal(stateAt(p, 10), 'open');
  assert.equal(p.taken, 0);
  assert.equal(p.listed, 1);
  assert.equal(p.over, false);
});

test('talento de classe real do mesmo nível ocupa o nó, com o de lista ao lado', () => {
  const real = talent(10, 'class');
  const p = talentProgress(
    slots({ classOnly: [10] }),
    [fromList(10), real],
    10
  );
  assert.equal(stateAt(p, 10), 'used');
  assert.equal(p.nodes[0].talent, real);
  assert.equal(p.taken, 1);
  assert.equal(p.listed, 1);
  assert.equal(p.over, false);
});

test('sem a marca o talento ocupa o nó como antes', () => {
  const p = talentProgress(
    slots({ classOnly: [10] }),
    [talent(10, 'class')],
    10
  );
  assert.equal(stateAt(p, 10), 'used');
  assert.equal(p.taken, 1);
});

if (failed) process.exit(1);
console.log('talentProgress branch ok');
