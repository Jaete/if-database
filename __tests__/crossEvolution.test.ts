/**
 * Pure rules of the origin roll and the cross-race evolutions:
 * `npm run test:origin`. The evolution here is made up. No database.
 */
import assert from 'node:assert/strict';
import { ORIGIN_TABLE, originBySlug, originForRoll } from '../lib/originCities';
import {
  evolutionBonusOf,
  hideRefusal,
  offerApplies,
  toPublicEvolution,
  type ICrossEvolution,
} from '../lib/crossEvolution';
import {
  attributeTotals,
  canFitAttributeCap,
  capAttributeTotals,
  creationIssues,
  type ICreationInput,
} from '../lib/creation';
import { addAttributePoints } from '../lib/levelUp';
import { computeUnarmedLine } from '../lib/combatMath';
import { diffSheet, REFUSED_EVOLUTION } from '../lib/sheetDiff';
import type { IRaceRulesInput } from '../lib/raceRules';
import { normalizeStats } from '../lib/staffStats';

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

const EVO: ICrossEvolution = {
  slug: 'zz-evo',
  name: 'Zz Evo',
  facts: [{ label: 'Acesso', value: 'Teste' }],
  traits: [{ name: 'Traço Zz', description: 'Fictício.' }],
  abilityBonusOverride: 'FOR+3, SAB+2',
  unarmedDice: '1d8',
  trigger: { origin: 'ilha-das-amazonas', sex: 'F' },
};
const bonus = evolutionBonusOf(EVO);

const race: IRaceRulesInput = {
  name: 'Zz',
  slug: 'zz',
  managed: true,
  abilityBonusOverride: 'FOR+2, LIVRE+1',
  subraces: [],
};

test('origin table: ten faces, only the tenth depends on the sex', () => {
  assert.deepEqual(
    ORIGIN_TABLE.map((r) => r.face),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
  );
  for (let face = 1; face < 10; face += 1) {
    assert.deepEqual(originForRoll(face, 'F'), originForRoll(face, 'M'));
  }
  assert.equal(originForRoll(2, 'M')?.name, 'Luvret');
  assert.equal(originForRoll(10, 'F')?.slug, 'ilha-das-amazonas');
  assert.equal(originForRoll(10, 'M')?.slug, 'andarilho');
  assert.equal(originForRoll(11, 'F'), null);
  assert.equal(originBySlug('andarilho')?.name, 'Andarilho');
});

test('offer: only the rolled city, with the trigger sex', () => {
  const rolled = { slug: 'ilha-das-amazonas', by: 'roll' as const };
  assert.ok(offerApplies({ sex: 'F', originCity: rolled }, EVO));
  assert.ok(!offerApplies({ sex: 'M', originCity: rolled }, EVO));
  assert.ok(
    !offerApplies({ sex: 'F', originCity: { ...rolled, by: 'staff' } }, EVO)
  );
  assert.ok(
    !offerApplies({ sex: 'F', originCity: { ...rolled, by: 'choice' } }, EVO)
  );
  assert.ok(
    !offerApplies({ sex: 'F', originCity: { slug: 'luvret', by: 'roll' } }, EVO)
  );
});

test('the public evolution never carries the trigger', () => {
  const pub = toPublicEvolution(EVO);
  assert.ok(!('trigger' in pub));
  assert.ok(!JSON.stringify(pub).includes('trigger'));
});

test('a refusal is removed; an accepted or absent decision stays', () => {
  assert.ok(
    !('crossEvolution' in hideRefusal({ crossEvolution: { slug: null } }))
  );
  assert.ok(
    'crossEvolution' in hideRefusal({ crossEvolution: { slug: 'zz-evo' } })
  );
  assert.equal(hideRefusal(null), null);
});

test('the evolution bonus adds apart from the racial cap', () => {
  const t = attributeTotals(
    { str: 15, con: 10 },
    race,
    undefined,
    ['con'],
    undefined,
    bonus
  );
  assert.deepEqual(
    [t.str.base, t.str.race, t.str.evolution, t.str.total, t.str.mod],
    [15, 2, 3, 20, 5]
  );
  assert.equal(t.con.total, 11);
  assert.equal(t.wis.total, 2);
  assert.equal(t.dex.evolution, 0);
});

test('mixed heritage: the evolution adds over the two origins', () => {
  const origin = (slug: string, dominant: boolean) => ({
    dominant,
    race: {
      name: slug,
      slug,
      abilityBonusOverride: 'FOR+2',
      subraces: [],
    },
  });
  const t = attributeTotals(
    { str: 10 },
    { name: 'Mix', slug: 'mix', choiceRules: [{ kind: 'x' }], subraces: [] },
    undefined,
    ['dex'],
    { origins: [origin('a', true), origin('b', false)] },
    bonus
  );
  assert.equal(t.str.race, 2);
  assert.equal(t.str.total, 15);
});

const input = (patch: Partial<ICreationInput>): ICreationInput => ({
  name: 'Zz',
  race,
  base: {},
  racialPicks: ['dex'],
  featureChoices: [],
  skills: [],
  cantrips: 0,
  prepared: 0,
  soft: {},
  ...patch,
});
const required = (patch: Partial<ICreationInput>, step: string) =>
  creationIssues(input(patch))
    .filter((i) => i.kind === 'required' && i.step === step)
    .map((i) => i.message);

test('origin issues only for sheets that roll', () => {
  assert.equal(required({}, 'origem').length, 0);
  assert.equal(
    required({ origin: { city: false, offerPending: false } }, 'origem').length,
    1
  );
  assert.equal(
    required({ origin: { city: false, offerPending: false } }, 'identidade')
      .length,
    1,
    'sex missing'
  );
  assert.equal(
    required({ sex: 'F', origin: { city: true, offerPending: true } }, 'origem')
      .length,
    1
  );
  assert.equal(
    required(
      { sex: 'F', origin: { city: true, offerPending: false } },
      'origem'
    ).length,
    0
  );
});

const rolled = (sums: number[], str: number, rest: number[]) =>
  input({
    method: 'roll',
    rollSums: sums,
    base: {
      str,
      dex: rest[0],
      con: rest[1],
      int: rest[2],
      wis: rest[3],
      cha: rest[4],
    },
    evolutionBonus: bonus,
  });

test('over 20 with a way out: required until redistributed', () => {
  const sums = [18, 14, 13, 12, 10, 8];
  const over = creationIssues(rolled(sums, 18, [14, 13, 12, 10, 8]));
  assert.ok(over.some((i) => /Força passa de 20 \(23\)/.test(i.message)));
  const ok = creationIssues(rolled(sums, 14, [18, 13, 12, 10, 8]));
  assert.ok(!ok.some((i) => /passa de/.test(i.message)));
});

test('over 20 with no way out: cut at 20, nothing blocks', () => {
  const sums = [18, 18, 18, 18, 18, 18];
  const args = {
    method: 'roll' as const,
    rollSums: sums,
    race,
    evolution: bonus,
  };
  assert.equal(canFitAttributeCap(args), false);
  assert.ok(
    !creationIssues(rolled(sums, 18, [18, 18, 18, 18, 18])).some((i) =>
      /passa de/.test(i.message)
    )
  );
  const totals = capAttributeTotals(
    attributeTotals(
      { str: 18, dex: 18, con: 18 },
      race,
      undefined,
      ['dex'],
      undefined,
      bonus
    ),
    false
  );
  assert.equal(totals.str.total, 20);
  assert.equal(totals.str.mod, 5);
  assert.equal(totals.str.capped, true);
  assert.equal(totals.dex.total, 19);
  assert.equal(totals.dex.capped, undefined);
  assert.equal(canFitAttributeCap({ ...args, method: 'pointBuy' }), true);
});

test('level up keeps the evolution bonus and the cut', () => {
  const out = addAttributePoints(
    {
      str: {
        base: 18,
        raceBonus: 2,
        evolutionBonus: 3,
        capped: true,
        total: 20,
      },
      con: { base: 14, evolutionBonus: 2, total: 16 },
    },
    { con: 1 }
  );
  assert.equal(out.str.total, 20);
  assert.equal(out.str.evolutionBonus, 3);
  assert.equal(out.con.total, 17);
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type TSheet = Record<string, any>;

test('staff edit lifts the cut for good; untouched attributes keep it', () => {
  const cut = {
    base: 17,
    raceBonus: 2,
    evolutionBonus: 3,
    capped: true,
    total: 20,
  };
  const stored = {
    playerStats: { str: cut, con: { ...cut } },
    stats: { str: '20', con: '20' },
  };
  const data: TSheet = {
    playerStats: {
      str: { ...cut, base: 18 },
      // The client cannot drop the flag by itself.
      con: { ...cut, capped: undefined },
    },
  };
  normalizeStats(data, stored);
  assert.equal(data.playerStats.str.total, 23);
  assert.equal(data.playerStats.str.capped, undefined);
  assert.equal(data.playerStats.con.total, 20);
  assert.equal(data.playerStats.con.capped, true);
  assert.deepEqual(data.stats, { str: '23', con: '20' });

  // Survives the next recalculation and the next staff save.
  const leveled = addAttributePoints(data.playerStats, { dex: 1 });
  assert.equal(leveled.str.total, 23);
  assert.equal(leveled.con.total, 20);
  const again: TSheet = {
    playerStats: { str: { ...data.playerStats.str, capped: true } },
  };
  normalizeStats(again, data);
  assert.equal(again.playerStats.str.total, 23);
  assert.equal(again.playerStats.str.capped, undefined);
});

test('unarmed die: the evolution replaces the default', () => {
  const mods = { str: 3 };
  const punch = computeUnarmedLine({ mods, proficiencyBonus: 2, dice: '1d8' });
  assert.match(JSON.stringify(punch.damage), /1d8/);
  const plain = computeUnarmedLine({ mods, proficiencyBonus: 2 });
  assert.match(JSON.stringify(plain.damage), /1d4/);
});

test('audit: one readable change, refusal spelled out', () => {
  const changes = diffSheet(
    {},
    {
      originCity: { slug: 'luvret', by: 'roll' },
      crossEvolution: { slug: null, by: 'offer' },
    }
  );
  assert.deepEqual(
    changes.map((c) => [c.path, c.after]),
    [
      ['originCity', 'Luvret'],
      ['crossEvolution', REFUSED_EVOLUTION],
    ]
  );
});

console.log(`\n${passed} testes ok`);
