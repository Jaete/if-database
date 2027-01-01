/**
 * Class 2.0 known spells: circle rules, learn rules and staff additions. No
 * database: the model lookups are replaced by fakes.
 * `npx tsx __tests__/kitSpells.test.ts`
 */
import assert from 'node:assert/strict';
import CharacterClassModel from '../db/classes/classes';
import PlayerModel from '../db/players/players';
import { redactPlayer } from '../db/players/redact';
import SheetAuditModel from '../db/sheetAudit/sheetAudits';
import SpellModel from '../db/spells/spells';
import type { IClassKit } from '../db/classes/classKit.d';
import { applyOverlay } from '../lib/classDoc/overlay';
import type { IClassDocIssue } from '../lib/classDoc/types';
import {
  castingNumbersOf,
  opensAt,
  whyNotLearn,
} from '../lib/classRules/casting';
import { learnSpell, outsideAdditions } from '../services/kitSpells.service';

const tests: [string, () => unknown][] = [];
const test = (name: string, fn: () => unknown) => tests.push([name, fn]);

const RULE = {
  attribute: 'int' as const,
  circles: [
    { fromLevel: 3, maxCircle: 1 },
    { fromLevel: 7, maxCircle: 2 },
    { fromLevel: 11, maxCircle: 3 },
    { fromLevel: 15, maxCircle: 4 },
  ],
  only: 'protection' as const,
};
const limits = (level: number) => ({
  level,
  opensAt: opensAt(RULE),
  only: RULE.only,
});
const ward = (circle: number) => ({ circle, protection: true });

test('circles open at 3, 3, 7, 11 and 15; none above the 4th', () => {
  assert.deepEqual(opensAt(RULE), [3, 3, 7, 11, 15]);
  assert.equal(whyNotLearn(ward(0), limits(3)), '');
  assert.match(whyNotLearn(ward(0), limits(2)), /nível 3/);
  assert.match(whyNotLearn(ward(2), limits(6)), /nível 7/);
  assert.equal(whyNotLearn(ward(2), limits(7)), '');
  assert.match(whyNotLearn(ward(5), limits(20)), /não abre/);
});

test('only Proteção spells may be learned', () => {
  assert.match(whyNotLearn({ circle: 1 }, limits(20)), /Proteção/);
});

test('a spell of one archetype alone is listed for that archetype only', () => {
  const spell = {
    circle: 1,
    protection: true,
    classIds: [],
    access: [{ classSlug: 'classe', archetypeId: 'um' }],
  };
  const of = (archetypeId: string) => ({
    ...limits(3),
    classId: 'abc',
    archetype: { classSlug: 'classe', archetypeId },
  });
  assert.equal(whyNotLearn(spell, of('um')), '');
  assert.match(whyNotLearn(spell, of('outro')), /lista da classe/);
  assert.match(
    whyNotLearn(spell, { ...limits(3), classId: 'abc' }),
    /lista da classe/
  );
});

test('DC and attack derive from INT and the staff overrides win', () => {
  const source = { attribute: 'int' as const, proficiency: 3 };
  const stats = (key: string) => (key === 'int' ? 3 : 1);
  const nums = castingNumbersOf(source, undefined, stats);
  assert.deepEqual([nums.dc, nums.attack], [14, 6]);
  const forced = castingNumbersOf(
    source,
    { castDC: 20, castAbility: 'Sabedoria' },
    stats
  );
  assert.deepEqual([forced.dc, forced.attack], [20, 4]);
});

test('the casting rule is read from the quoted table of the power', () => {
  const power = {
    id: 'energia',
    ref: 'P56',
    name: 'Energia',
    tags: [],
    costs: [],
    archetypeId: 'arcano',
    description: 'Atributo de conjuração: INT. Só Proteção.',
    tables: [
      {
        head: ['Nível do personagem', 'Círculos disponíveis'],
        rows: [
          ['1–2', 'Nenhum'],
          ['3–6', '0 e 1º'],
          ['7–10', 'Até o 2º'],
        ],
      },
      { head: ['Círculo', 'Custo de referência'], rows: [['0', '0 MP']] },
    ],
  };
  const kit = {
    archetypes: [{ id: 'arcano' }],
    powers: [power],
    choiceSets: [],
  } as unknown as IClassKit;
  const issues: IClassDocIssue[] = [];
  applyOverlay(
    kit,
    {
      archetypeCasting: [
        {
          id: 'arcano',
          ref: 'P56',
          attribute: 'int',
          quote: 'Atributo de conjuração: INT.',
          only: 'protection',
          onlyQuote: 'Só Proteção.',
        },
      ],
    },
    power.description,
    issues
  );
  assert.deepEqual(issues, []);
  assert.deepEqual(kit.archetypes[0].casting, {
    attribute: 'int',
    circles: [
      { fromLevel: 3, maxCircle: 1 },
      { fromLevel: 7, maxCircle: 2 },
    ],
    only: 'protection',
    referenceCosts: [0],
  });
});

test('what a staff draft adds outside the rules is named', () => {
  const catalog = [
    { _id: 'a', name: 'Escudo', circle: 1, protection: true },
    { _id: 'b', name: 'Bola de Fogo', circle: 3 },
    { _id: 'c', name: 'Antiga', circle: 4 },
  ];
  const names = outsideAdditions(
    { spellRefs: [{ spellId: 'c', prepared: true }] },
    {
      spellRefs: ['a', 'b', 'c'].map((spellId) => ({
        spellId,
        prepared: true,
      })),
      spellLevels: [
        { level: 4, spells: [{ name: 'Allegro' }] },
        { level: 1, spells: [{ name: 'Vigília' }] },
      ],
    },
    catalog,
    limits(7)
  );
  assert.deepEqual(names, ['Bola de Fogo', 'Allegro']);
});

test('a reserved archetype hides the known spells from public reads', () => {
  const doc = {
    archetype: { slug: 'x' },
    playerSpellcasting: { spellRefs: [{ spellId: 'a' }] },
  };
  const out = redactPlayer(doc, false, new Set(['x']));
  assert.equal('playerSpellcasting' in out, false);
});

// ── Learning ─────────────────────────────────────────────

const ID = 'c'.repeat(24);
const SPELLS: Record<string, object> = {
  ['1'.repeat(24)]: { _id: '1'.repeat(24), name: 'Escudo', ...ward(1) },
  ['2'.repeat(24)]: { _id: '2'.repeat(24), name: 'Fogo', circle: 1 },
  ['3'.repeat(24)]: { _id: '3'.repeat(24), name: 'Pele', ...ward(4) },
};
let player: Record<string, unknown>;
let written: Record<string, unknown> | null;

const query = (value: unknown) => ({
  select() {
    return this;
  },
  lean: async () => value,
});
const fake = (model: object, method: string, fn: unknown) =>
  Object.assign(model, { [method]: fn });

fake(PlayerModel, 'findById', () => query(player));
fake(PlayerModel, 'findOneAndUpdate', (_: unknown, update: object) => {
  written = update as Record<string, unknown>;
  return query({ _id: ID });
});
fake(CharacterClassModel, 'findById', () =>
  query({
    edition: 2,
    kit: {
      status: 'published',
      archetypes: [{ id: 'arcano', casting: RULE }],
    },
  })
);
fake(SpellModel, 'findById', (id: string) => query(SPELLS[id] ?? null));
fake(SheetAuditModel, 'create', async () => ({}));
fake(SheetAuditModel, 'findOne', () => query(null));

const owner = {
  username: 'u',
  forumUserId: 1,
  role: 'user',
  isOwner: true,
  isStaff: false,
};
const sheet = (known: string[] = []) => ({
  _id: ID,
  classId: 'a'.repeat(24),
  level: 7,
  archetype: { slug: 'arcano' },
  playerSpellcasting: {
    spellRefs: known.map((spellId) => ({ spellId, prepared: true })),
  },
});

const refuses = async (spell: string, message: RegExp, actor = owner) => {
  written = null;
  await assert.rejects(learnSpell(ID, spell.repeat(24), actor), message);
  assert.equal(written, null);
};

test('a draft spell is never learned', async () => {
  player = sheet();
  SPELLS['4'.repeat(24)] = {
    _id: '4'.repeat(24),
    name: 'Rascunho',
    status: 'draft',
    ...ward(1),
  };
  await refuses('4', /não encontrada/);
});

test('the owner learns an eligible spell', async () => {
  player = sheet();
  written = null;
  await learnSpell(ID, '1'.repeat(24), owner);
  assert.deepEqual(
    (written as unknown as { $set: { playerSpellcasting: unknown } }).$set
      .playerSpellcasting,
    { spellRefs: [{ spellId: '1'.repeat(24), prepared: true }] }
  );
});

test('refusals write nothing', async () => {
  player = sheet();
  await refuses('2', /Proteção/);
  await refuses('3', /nível 15/);
  await refuses('9', /não encontrada/);
  await refuses('1', /modo de edição/, {
    ...owner,
    isOwner: false,
    isStaff: true,
  });
  player = sheet(['1'.repeat(24)]);
  await refuses('1', /já conhecida/);
  player = { ...sheet(), archetype: { slug: 'outro' } };
  await refuses('1', /não aprende/);
});

async function main() {
  let passed = 0;
  for (const [name, fn] of tests) {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  }
  console.log(`${passed} passed`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
