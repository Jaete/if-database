/**
 * Level-up of a class 2.0, through the services. No database: the model calls
 * are replaced by fakes over one in-memory sheet.
 * `npx tsx __tests__/levelUpKit.test.ts`
 */
import assert from 'node:assert/strict';
import CharacterClassModel from '../db/classes/classes';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import EnergyRollModel from '../db/playerProgress/energyRolls';
import HpRollModel from '../db/playerProgress/hpRolls';
import PlayerEventModel from '../db/playerProgress/playerEvents';
import PlayerModel from '../db/players/players';
import { redactPlayer } from '../db/players/redact';
import { applyKitConPools } from '../services/kitConPools';
import SheetAuditModel from '../db/sheetAudit/sheetAudits';
import TalentModel from '../db/talents/talents';
import TalentGrantModel from '../db/talentGrants/talentGrants';
import type { IClassKit } from '../db/classDrafts/classKit.d';
import type {
  IKitLevelPlan,
  IKitSealChoices,
  ILevelLock,
} from '../lib/levelUp';
import { staffClassPicks } from '../services/levelUpKit.service';
import {
  answerKitPicks,
  chooseLateArchetype,
  getKitPending,
  getKitStaffOptions,
} from '../services/levelUpKit.service';
import { initialDraft, reconcileDraft } from '../lib/kitDraft';
import { retrain } from '../lib/classRules';
import {
  editSealedLevel,
  getLevelPlan,
  getSealedPlan,
  reopenLevel,
  rollEnergy,
  rollHp,
  sealLevel,
} from '../services/levelUp.service';
import { xpToNext } from '../lib/xp';
import { kit as fixture } from './fixtures/classRules/kit';

type Doc = Record<string, unknown>;

const KIT_ID = 'a'.repeat(24);
const PLAYER_ID = 'c'.repeat(24);

const kit: IClassKit = structuredClone(fixture);
kit.energyDie = 'd8 (Chi)';
kit.choiceSets.push({
  status: 'draft',
  pending: [],
  id: 'familias-de-armas',
  name: 'Famílias',
  picks: [{ level: 1, count: 1 }],
  freeText: true,
  options: [],
});
kit.powers.find((p) => p.id === 'geral-9')!.status = 'reserved';
const klass = { _id: KIT_ID, name: 'Teste', edition: 2, kit };

let sheet: Doc;
let clock = 0;
const reset = (over: Doc = {}) => {
  sheet = {
    _id: PLAYER_ID,
    name: 'zz-test',
    classId: KIT_ID,
    level: 1,
    experience: { current: 1_000_000 },
    playerStats: {
      str: { base: 14, total: 14 },
      con: { base: 14, total: 14 },
    },
    combat: { hp: { value: 12 } },
    chi: { current: 10, max: 10 },
    proficiencyBonus: 2,
    classPicks: {
      choices: [{ setId: 'familias-de-armas', optionId: 'Espadas' }],
      techniques: [
        { slotLevel: 1, powerId: 'geral-0', acquiredAtLevel: 1 },
        { slotLevel: 1, powerId: 'geral-1', acquiredAtLevel: 1 },
      ],
    },
    updatedAt: new Date(++clock),
    ...over,
  };
  rolls.hp.clear();
  rolls.energy.clear();
};

const query = (value: unknown) => ({
  select() {
    return this;
  },
  sort() {
    return this;
  },
  lean: async () => structuredClone(value),
});
const fake = (model: object, method: string, fn: unknown) =>
  Object.assign(model, { [method]: fn });

fake(CharacterClassModel, 'findById', () => query(klass));
fake(ItemCategoryModel, 'find', () =>
  query([{ name: 'Espadas' }, { name: 'Machados' }, { name: 'Espadas' }])
);
fake(TalentModel, 'find', () =>
  query([
    { slug: 'alerta', name: 'Alerta', description: 'd' },
    { slug: 'vigor', name: 'Vigor', description: 'd' },
  ])
);
fake(TalentGrantModel, 'find', () => query([]));
fake(PlayerModel, 'findById', () => query(sheet));
fake(PlayerModel, 'updateOne', async (filter: Doc) => {
  if (filter.level !== sheet.level) return { matchedCount: 0 };
  sheet.updatedAt = new Date(++clock);
  return { matchedCount: 1 };
});
fake(PlayerModel, 'findOneAndUpdate', (filter: Doc, update: { $set: Doc }) => {
  const at = filter.updatedAt as Date | undefined;
  if (at && at.getTime() !== (sheet.updatedAt as Date).getTime()) {
    return query(null);
  }
  for (const [path, value] of Object.entries(update.$set)) {
    const keys = path.split('.');
    let node = sheet;
    for (const key of keys.slice(0, -1)) {
      node = (node[key] ??= {}) as Doc;
    }
    node[keys.at(-1)!] = structuredClone(value);
  }
  sheet.updatedAt = new Date(++clock);
  return query(sheet);
});

const rolls = { hp: new Map<number, Doc>(), energy: new Map<number, Doc>() };
for (const [model, store] of [
  [HpRollModel, rolls.hp],
  [EnergyRollModel, rolls.energy],
] as const) {
  fake(model, 'init', async () => {});
  fake(model, 'findOne', (f: { level: number }) =>
    query(store.get(f.level) ?? null)
  );
  fake(model, 'deleteOne', async () => ({}));
  fake(model, 'create', async (doc: Doc) => {
    store.set(doc.level as number, doc);
    return doc;
  });
}
fake(PlayerEventModel, 'create', async () => ({ _id: 'e' }));
fake(PlayerEventModel, 'deleteOne', async () => ({}));
fake(PlayerEventModel, 'updateOne', async () => ({}));
fake(SheetAuditModel, 'findOne', () => query(null));
fake(SheetAuditModel, 'findOneAndUpdate', () => query(null));
fake(SheetAuditModel, 'create', async () => ({}));

const owner = {
  username: 'dono',
  forumUserId: 7,
  isStaff: false,
  isOwner: true,
};
const admin = {
  username: 'staff',
  forumUserId: 1,
  isStaff: true,
  isOwner: false,
};

const published = () => (kit.status = 'published');
const locks = () => (sheet.levelLocks ?? []) as ILevelLock[];
const picks = () =>
  sheet.classPicks as {
    techniques: { slotLevel: number; powerId: string }[];
    choices: { setId: string; optionId: string }[];
    archetypeChosenAtLevel?: number;
    retrainClosed?: boolean;
  };
const hp = () => (sheet.combat as { hp: { value: number } }).hp.value;
const chi = () => sheet.chi as { current: number; max: number };
const tech = (slotLevel: number, powerId: string) => ({ slotLevel, powerId });
const fixed: Pick<IKitSealChoices, 'hp' | 'energy'> = {
  hp: { mode: 'fixed' },
  energy: { mode: 'fixed' },
};
const elements = [
  { setId: 'elementos', optionId: 'fogo' },
  { setId: 'elementos', optionId: 'agua' },
];
const seal = (choices: Partial<IKitSealChoices>, actor = owner) =>
  sealLevel(PLAYER_ID, { ...fixed, ...choices }, actor);
const refused = (fn: () => Promise<unknown>, message: RegExp) =>
  assert.rejects(fn, (e: Error) => {
    assert.match(e.message, message);
    return true;
  });

let passed = 0;
const test = async (name: string, fn: () => unknown) => {
  try {
    reset();
    published();
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

async function main() {
  await test('a player cannot use an unfinished class', async () => {
    kit.status = 'draft';
    await refused(() => getLevelPlan(PLAYER_ID, owner), /reformulação/);
    await refused(() => seal({ techniques: [] }), /reformulação/);
    await refused(() => rollHp(PLAYER_ID, owner), /reformulação/);
    assert.equal(await getKitPending(PLAYER_ID, owner), null);
    await getLevelPlan(PLAYER_ID, admin);
  });

  await test('plan: slots, pools, nothing reserved', async () => {
    const plan = (await getLevelPlan(
      PLAYER_ID,
      owner
    )) as unknown as IKitLevelPlan;
    assert.equal(plan.edition, 2);
    assert.deepEqual(plan.techniques.openSlots, [2]);
    assert.deepEqual([plan.hp.die, plan.hp.fixed], [10, 5]);
    assert.deepEqual([plan.energy!.die, plan.energy!.fixed], [8, 4]);
    assert.equal(plan.universal, null);
    assert.equal(plan.archetype, null);
    assert.doesNotMatch(JSON.stringify(plan), /geral-9/);
  });

  await test('the level technique is mandatory and checked', async () => {
    await refused(() => seal({}), /técnica marcial do nível 2/);
    await refused(
      () => seal({ techniques: [tech(2, 'geral-0')] }),
      /Já escolhida/
    );
    await refused(
      () => seal({ techniques: [tech(2, 'geral-9')] }),
      /^Técnica inexistente/
    );
    await refused(
      () => seal({ techniques: [tech(2, 'avancada')] }),
      /Requer nível 11/
    );
    await refused(
      () => seal({ techniques: [tech(2, 'geral-2'), tech(2, 'geral-3')] }),
      /vaga/
    );
    assert.equal(sheet.level, 1);
  });

  await test('half gains, CON mod, spent Chi stays spent', async () => {
    chi().current = 4;
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.equal(sheet.level, 2);
    assert.equal(hp(), 12 + 5 + 2);
    assert.deepEqual(chi(), { max: 16, current: 10 });
    assert.equal(
      (sheet.experience as { current: number }).current,
      1_000_000 - xpToNext(1)!
    );
  });

  await test('missing pools start from the whole table', async () => {
    delete sheet.chi;
    sheet.combat = {};
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.equal(hp(), 12 + 7);
    assert.deepEqual(chi(), { max: 16, current: 16 });
  });

  await test('one server roll per level and pool, then it binds', async () => {
    const first = await rollHp(PLAYER_ID, owner);
    const again = await rollHp(PLAYER_ID, owner);
    assert.equal(again.rollId, first.rollId);
    const energy = await rollEnergy(PLAYER_ID, owner);
    assert.equal(energy.die, 8);
    await refused(
      () => seal({ techniques: [tech(2, 'geral-2')] }),
      /definitivo/
    );
    await seal({
      techniques: [tech(2, 'geral-2')],
      hp: { mode: 'roll' },
      energy: { mode: 'roll' },
    });
    assert.equal(hp(), 12 + first.result + 2);
    assert.equal(chi().max, 10 + energy.result + 2);
  });

  await test('archetype deferrable; taken at 3 with choices', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await refused(
      () => seal({ archetypeId: 'livre' }),
      /Elementos: falta escolher 2/
    );
    await seal({});
    assert.equal(sheet.level, 3);
    assert.equal(sheet.archetype, null);
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    await seal({
      archetypeId: 'livre',
      choices: elements,
      retrain: [tech(1, 'geral-0'), tech(1, 'exclusiva'), tech(2, 'geral-2')],
    });
    assert.deepEqual(sheet.archetype, { slug: 'livre' });
    assert.equal(picks().archetypeChosenAtLevel, 3);
    assert.equal(picks().retrainClosed, true);
    assert.ok(picks().techniques.some((t) => t.powerId === 'exclusiva'));

    // Reopening brings the old technique and the retraining right back.
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    assert.equal(sheet.level, 2);
    assert.equal(sheet.archetype, null);
    assert.equal(picks().retrainClosed, undefined);
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-1', 'geral-2']
    );
    assert.equal(picks().choices.length, 1);
    assert.equal(hp(), 12 + 7);
    assert.deepEqual(chi(), { max: 16, current: 16 });
  });

  await test('late archetype: one write, owner only, undoable', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    const body = () => ({
      archetypeId: 'livre',
      choices: elements,
      updatedAt: sheet.updatedAt,
    });
    await refused(
      () => chooseLateArchetype(PLAYER_ID, body(), admin),
      /modo de edição/
    );
    await refused(
      () =>
        chooseLateArchetype(
          PLAYER_ID,
          { ...body(), updatedAt: new Date(0) },
          owner
        ),
      /mudou/
    );
    await refused(
      () => chooseLateArchetype(PLAYER_ID, { ...body(), choices: [] }, owner),
      /Elementos/
    );
    assert.equal(sheet.archetype, null);
    const before = [hp(), chi().max];
    await chooseLateArchetype(PLAYER_ID, body(), owner);
    assert.deepEqual(sheet.archetype, { slug: 'livre' });
    assert.equal(picks().retrainClosed, true);
    assert.deepEqual([hp(), chi().max], before);
    assert.equal(locks()[1].choices.kit?.archetypeId, 'livre');
    await refused(
      () => chooseLateArchetype(PLAYER_ID, body(), owner),
      /já foi escolhido/
    );
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    assert.equal(sheet.archetype, null);
    assert.equal(picks().choices.length, 1);
    assert.equal(picks().retrainClosed, undefined);
  });

  await test('level 4: attributes and talent, CON retroactive', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    await refused(() => seal({}), /2 pontos/);
    await refused(() => seal({ attributes: { con: 2 } }), /1 talento/);
    const [beforeHp, beforeChi] = [hp(), chi().max];
    chi().current = 1;
    await seal({ attributes: { con: 2 }, talentKeys: ['alerta'] });
    // CON 14 → 16: +1 on levels 1 to 3, plus the new level with +3.
    assert.equal(hp(), beforeHp + 3 + 8);
    assert.deepEqual(chi(), { max: beforeChi + 3 + 7, current: 8 });
    assert.equal((sheet.talents as unknown[]).length, 1);
    assert.equal(sheet.talentMilestones, undefined);

    await reopenLevel(PLAYER_ID, 4, 'teste', admin);
    assert.deepEqual([hp(), chi().max], [beforeHp, beforeChi]);
    assert.equal(chi().current, 1);
    assert.equal((sheet.talents as unknown[]).length, 0);
  });

  await test('a manual staff adjustment survives the reopen', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    (sheet.combat as { hp: { value: number } }).hp.value += 10;
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    assert.equal(hp(), 22);
  });

  await test('staff edit of an earlier level keeps later picks', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
    await seal({ techniques: [tech(5, 'geral-3')] });
    const before = [hp(), chi().max];
    await editSealedLevel(
      PLAYER_ID,
      2,
      { ...fixed, techniques: [tech(2, 'geral-4')] },
      'troca',
      admin
    );
    assert.equal(sheet.level, 5);
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-1', 'geral-3', 'geral-4']
    );
    assert.deepEqual([hp(), chi().max], before);
    assert.equal(locks().length, 4);
  });

  await test('pending picks: the owner answers under the rules', async () => {
    Object.assign(sheet, { level: 2, classPicks: {} });
    const pending = await getKitPending(PLAYER_ID, owner);
    assert.deepEqual(pending!.techniques.openSlots, [1, 1, 2]);
    assert.equal(pending!.choices[0].options.length, 2);
    await refused(
      () =>
        answerKitPicks(
          PLAYER_ID,
          {
            choices: [{ setId: 'familias-de-armas', optionId: 'Colher' }],
          },
          owner
        ),
      /inexistente/
    );
    await answerKitPicks(
      PLAYER_ID,
      {
        choices: [{ setId: 'familias-de-armas', optionId: 'Machados' }],
        techniques: [tech(1, 'geral-0')],
      },
      owner
    );
    assert.equal(picks().techniques.length, 1);
  });

  await test('staff picks: no rule, only existing pieces', () => {
    const stored = staffClassPicks(kit, {
      techniques: [tech(2, 'avancada')],
      choices: [{ setId: 'elementos', optionId: 'fogo' }],
      retrainClosed: true,
    });
    assert.equal(stored!.techniques![0].powerId, 'avancada');
    assert.throws(
      () => staffClassPicks(kit, { techniques: [tech(1, 'nada')] }),
      /inexistente/
    );
  });

  await test('raw picks in the locks never leave a public read', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    const open = redactPlayer({ levelLocks: locks() }, false);
    assert.doesNotMatch(JSON.stringify(open), /powerId|"kit"/);
    const staff = redactPlayer({ levelLocks: locks() }, true);
    assert.match(JSON.stringify(staff), /"kit"/);
  });

  // ── Editing a level a retraining rewrote ──

  /** Never more techniques in a slot level than the table has slots. */
  const oneEachSlot = () => {
    const count = new Map<number, number>();
    for (const t of picks().techniques) {
      count.set(t.slotLevel, (count.get(t.slotLevel) ?? 0) + 1);
    }
    for (const [level, n] of count) {
      assert.ok(n <= (level === 1 ? 2 : 1), `${n} na vaga ${level}`);
    }
  };
  const held = () =>
    picks()
      .techniques.map((t) => `${t.slotLevel}:${t.powerId}`)
      .sort();
  const stored = (level: number) =>
    locks().find((l) => l.level === level)!.choices.kit!;
  const edit = (level: number, choices: IKitSealChoices) =>
    editSealedLevel(PLAYER_ID, level, choices, 'ajuste', admin);
  const retrained = [
    tech(1, 'geral-0'),
    tech(1, 'geral-1'),
    tech(2, 'exclusiva'),
  ];

  await test('edit of a level whose technique was retrained', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({ archetypeId: 'livre', choices: elements, retrain: retrained });
    const after = held();

    // Same choices again: the retraining stays.
    await edit(2, stored(2));
    oneEachSlot();
    assert.deepEqual(held(), after);

    // Another technique: the staff's takes the slot.
    await edit(2, { ...fixed, techniques: [tech(2, 'geral-4')] });
    oneEachSlot();
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-4']);

    // The retraining level no longer brings the old replacement back.
    await edit(3, stored(3));
    oneEachSlot();
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-4']);

    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    oneEachSlot();
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-4']);
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1']);
  });

  await test('edit of a level that took a late archetype', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    await seal({ attributes: { str: 2 }, talentKeys: ['alerta'] });
    await seal({ techniques: [tech(5, 'geral-4')] });
    await chooseLateArchetype(
      PLAYER_ID,
      {
        archetypeId: 'livre',
        choices: elements,
        retrain: [...retrained, tech(5, 'geral-6')],
        updatedAt: sheet.updatedAt,
      },
      owner
    );
    const after = held();
    oneEachSlot();

    await edit(5, stored(5));
    oneEachSlot();
    assert.deepEqual(held(), after);
    assert.equal(picks().archetypeChosenAtLevel, 5);

    await edit(2, stored(2));
    oneEachSlot();
    assert.deepEqual(held(), after);

    await reopenLevel(PLAYER_ID, 5, 'teste', admin);
    assert.deepEqual(held(), ['1:geral-0', '1:geral-1', '2:geral-2']);
  });

  // ── CON changed by the staff edit ──

  const conEdit = async (total: number, extra: Doc = {}) => {
    const data: Doc = {
      playerStats: {
        ...(sheet.playerStats as Doc),
        con: { base: total, total },
      },
      ...extra,
    };
    await applyKitConPools(sheet, data);
    Object.assign(sheet, structuredClone(data), {
      updatedAt: new Date(++clock),
    });
    return data;
  };

  await test('staff CON change is retroactive on HP and Chi', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    chi().current = 6;
    const [beforeHp, beforeMax] = [hp(), chi().max];
    // CON 14 → 20: +3 on each of the two levels.
    await conEdit(20);
    assert.equal(hp(), beforeHp + 6);
    assert.deepEqual(chi(), { max: beforeMax + 6, current: 6 });

    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    assert.equal(hp(), 12 + 3);
    assert.equal(chi().max, 10 + 3);
  });

  await test('a manual adjustment and a typed value survive', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    (sheet.combat as { hp: { value: number } }).hp.value += 10;
    const adjusted = hp();
    await conEdit(16);
    assert.equal(hp(), adjusted + 2);

    await conEdit(20, {
      combat: { hp: { value: 50 } },
      chi: { max: 40, current: chi().current },
    });
    assert.equal(hp(), 50);
    assert.equal(chi().max, 40);

    // An echo of the stored values is not typing.
    await conEdit(14, {
      combat: structuredClone(sheet.combat),
      chi: { ...chi() },
    });
    assert.equal(hp(), 50 - 6);
    assert.equal(chi().max, 34);
  });

  // ── Rolls, staff mode, spent Chi ──

  await test('a roll made while a half is sealed stops the seal', async () => {
    const find = HpRollModel.findOne;
    let rolled = false;
    // The roll lands right after the seal looked for one.
    fake(HpRollModel, 'findOne', (f: { level: number }) => {
      const seen = query(rolls.hp.get(f.level) ?? null);
      if (rolled) return seen;
      rolled = true;
      return {
        lean: async () => {
          await rollHp(PLAYER_ID, owner);
          return null;
        },
      };
    });
    try {
      await refused(
        () => seal({ techniques: [tech(2, 'geral-2')] }),
        /mudou|não pôde|outro/i
      );
      assert.equal(sheet.level, 1);
    } finally {
      Object.assign(HpRollModel, { findOne: find });
    }
  });

  await test('staff may swap half and roll when editing', async () => {
    await rollHp(PLAYER_ID, owner);
    await seal({ techniques: [tech(2, 'geral-2')], hp: { mode: 'roll' } });
    const base = () => locks()[0].hp.base;
    const result = base();
    await edit(2, { ...fixed, techniques: [tech(2, 'geral-2')] });
    assert.equal(base(), 5);
    assert.equal(hp(), 12 + 5 + 2);
    await edit(2, {
      ...fixed,
      techniques: [tech(2, 'geral-2')],
      hp: { mode: 'roll' },
    });
    assert.equal(base(), result);
  });

  await test('reopening and sealing again returns no spent Chi', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({});
    chi().current = 1;
    await reopenLevel(PLAYER_ID, 3, 'teste', admin);
    assert.equal(chi().current, 0);
    await reopenLevel(PLAYER_ID, 2, 'teste', admin);
    await seal({ techniques: [tech(2, 'geral-2')] });
    assert.equal(chi().current, 0);
    await seal({});
    assert.equal(chi().current, 1);
  });

  await test('a technique that left the class can be swapped', async () => {
    const gone = { ...tech(1, 'sumiu'), acquiredAtLevel: 1 };
    const kept = { ...tech(2, 'geral-2'), acquiredAtLevel: 2 };
    Object.assign(sheet, {
      level: 2,
      classPicks: { techniques: [gone, kept], choices: [] },
    });
    const pending = await getKitPending(PLAYER_ID, owner);
    assert.deepEqual(pending!.gone, [1]);
    assert.deepEqual(pending!.techniques.openSlots, [1, 1]);
    // A pick for another level leaves it where it was.
    await refused(
      () =>
        answerKitPicks(PLAYER_ID, { techniques: [tech(2, 'geral-3')] }, owner),
      /vaga de técnica livre/
    );
    await answerKitPicks(
      PLAYER_ID,
      { techniques: [tech(1, 'geral-0')] },
      owner
    );
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-2']
    );
  });

  await test('a staff edit rolls the die of its own level', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await refused(() => rollHp(PLAYER_ID, owner, 2), /autorizado/);
    await refused(() => rollHp(PLAYER_ID, admin, 3), /não está selado/);
    const rolled = await rollHp(PLAYER_ID, admin, 2);
    await rollEnergy(PLAYER_ID, admin, 2);
    assert.deepEqual([...rolls.hp.keys()], [2]);
    assert.deepEqual([...rolls.energy.keys()], [2]);
    await edit(2, {
      techniques: [tech(2, 'geral-2')],
      hp: { mode: 'roll' },
      energy: { mode: 'roll' },
    });
    assert.equal(locks()[0].hp.base, rolled.result);
  });

  await test('a reserved technique frees its slot for the owner', async () => {
    const kept = { ...tech(1, 'geral-9'), acquiredAtLevel: 1 };
    Object.assign(sheet, { classPicks: { techniques: [kept], choices: [] } });
    const pending = await getKitPending(PLAYER_ID, owner);
    assert.deepEqual(pending!.gone, [1]);
    await answerKitPicks(
      PLAYER_ID,
      { techniques: [tech(1, 'geral-0'), tech(1, 'geral-1')] },
      owner
    );
    assert.deepEqual(
      picks()
        .techniques.map((t) => t.powerId)
        .sort(),
      ['geral-0', 'geral-1']
    );
  });

  await test('retraining does not judge again what stayed', async () => {
    const tech0 = (slotLevel: number, powerId: string) => ({
      slotLevel,
      powerId,
      acquiredAtLevel: slotLevel,
    });
    // Staff placement against the rules: the power asks for a higher level.
    const high = kit.powers.find((p) => p.id === 'geral-8')!;
    const before = high.level;
    high.level = 9;
    try {
      const sheetOf = {
        level: 3,
        race: {},
        archetype: { id: kit.archetypes[0].id, chosenAtLevel: 3 },
        techniques: [tech0(1, 'geral-8'), tech0(1, 'geral-0')],
        choices: [],
      };
      const same = retrain(kit, sheetOf, [
        tech(1, 'geral-8'),
        tech(1, 'geral-1'),
      ]);
      assert.ok(same.ok, JSON.stringify(same));
      // The same technique is still no new choice for the player.
      const added = retrain(kit, sheetOf, [
        tech(1, 'geral-8'),
        tech(1, 'geral-8'),
      ]);
      assert.ok(!added.ok);
      const moved = retrain(
        kit,
        {
          ...sheetOf,
          techniques: [tech0(1, 'geral-8'), tech0(2, 'geral-0')],
        },
        [tech(1, 'geral-1'), tech(2, 'geral-8')]
      );
      assert.ok(!moved.ok);
    } finally {
      high.level = before;
    }
  });

  await test('retraining with a removed technique on the sheet', async () => {
    for (const lost of ['sumiu', 'geral-9']) {
      reset({
        level: 3,
        classPicks: {
          techniques: [
            { ...tech(1, lost), acquiredAtLevel: 1 },
            { ...tech(1, 'geral-1'), acquiredAtLevel: 1 },
          ],
          choices: [],
        },
      });
      const pending = await getKitPending(PLAYER_ID, owner);
      assert.equal(pending!.techniques.current.length, 1);
      await chooseLateArchetype(
        PLAYER_ID,
        {
          archetypeId: 'livre',
          choices: elements,
          retrain: [tech(1, 'geral-4')],
          updatedAt: sheet.updatedAt,
        },
        owner
      );
      assert.deepEqual(
        picks()
          .techniques.map((t) => t.powerId)
          .sort(),
        ['geral-4', lost].sort()
      );
    }
  });

  await test('a staff save passes what the sheet already holds', () => {
    const stored = {
      techniques: [{ ...tech(1, 'sumiu'), acquiredAtLevel: 1 }],
      choices: [{ setId: 'extinto', optionId: 'x' }],
    };
    const saved = staffClassPicks(
      kit,
      {
        techniques: [...stored.techniques, tech(2, 'geral-2')],
        choices: stored.choices,
      },
      stored
    );
    assert.deepEqual(
      saved!.techniques!.map((t) => t.powerId),
      ['sumiu', 'geral-2']
    );
    assert.deepEqual(saved!.choices, stored.choices);
    // Moved to another slot, or typed anew, it is a new entry.
    assert.throws(
      () => staffClassPicks(kit, { techniques: [tech(2, 'sumiu')] }, stored),
      /inexistente/
    );
    assert.throws(
      () =>
        staffClassPicks(
          kit,
          { choices: [{ setId: 'extinto', optionId: 'y' }] },
          stored
        ),
      /não existe/
    );
  });

  await test('staff archetype swap shows the real reasons', async () => {
    Object.assign(sheet, {
      level: 3,
      archetype: { slug: 'livre' },
    });
    const options = (await getKitStaffOptions(PLAYER_ID, admin))!.archetypes;
    assert.doesNotMatch(JSON.stringify(options), /já foi escolhido/);
    assert.equal(options.find((a) => a.id === 'livre')!.eligible, true);
    assert.equal(options.find((a) => a.id === 'anao')!.eligible, false);
  });

  await test('an edit draft makes no swap of what stayed', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    await seal({
      archetypeId: 'livre',
      choices: elements,
      retrain: [retrained[0], retrained[1], tech(2, 'exclusiva')],
    });
    const plan = (await getSealedPlan(
      PLAYER_ID,
      3,
      admin
    )) as unknown as IKitLevelPlan;
    const draft = initialDraft(plan, true);
    assert.deepEqual(Object.values(draft.swaps), [
      { powerId: 'exclusiva', option: undefined },
    ]);
  });

  await test('a kept draft is judged against the plan', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    const read = async () =>
      (await getLevelPlan(PLAYER_ID, owner)) as unknown as IKitLevelPlan;
    const before = await read();
    const kept = {
      ...initialDraft(before, false),
      archetypeId: 'livre',
      swaps: { 0: { powerId: 'geral-5' } },
    };
    assert.equal(reconcileDraft(before, kept, false).archetypeId, 'livre');
    // The archetype is taken elsewhere.
    Object.assign(sheet, { level: 2, archetype: { slug: 'livre' } });
    const after = reconcileDraft(await read(), kept, false);
    assert.equal(after.archetypeId, null);
    assert.deepEqual(after.swaps, {});
  });

  await test('edit of a level whose technique left the class', async () => {
    await seal({ techniques: [tech(2, 'geral-2')] });
    const all = kit.powers;
    kit.powers = all.filter((p) => p.id !== 'geral-2');
    try {
      const plan = (await getSealedPlan(
        PLAYER_ID,
        2,
        admin
      )) as unknown as IKitLevelPlan;
      const draft = initialDraft(plan, true);
      assert.equal(
        reconcileDraft(plan, draft, true).picks[0].powerId,
        'geral-2'
      );
      await edit(2, { ...fixed, techniques: [tech(2, 'geral-2')] });
      assert.ok(picks().techniques.some((t) => t.powerId === 'geral-2'));
      // Anything the lock does not hold still has to exist.
      await refused(
        () => edit(2, { ...fixed, techniques: [tech(2, 'nenhuma')] }),
        /Técnica inexistente/
      );
    } finally {
      kit.powers = all;
    }
  });

  console.log(`${passed} passed`);
}

main().then(() => process.exit(process.exitCode ?? 0));
