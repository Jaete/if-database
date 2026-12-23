/**
 * The dormant/active switch of the point-based heritage, end to end, against
 * the REAL database with a temporary mixed race, temporary origins and
 * temporary matrix rows. The real Mestiço document and matrix are never
 * touched. Everything is INVENTED and removed before and after.
 * `ALLOW_DB_TESTS=1 npm run test:hybrid:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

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

const MARK = 'zz-hybrid-test';
const SLUGS = ['zz-hyb-mix', 'zz-hyb-alfa', 'zz-hyb-beta', 'zz-hyb-gama'];
const admin = {
  username: 'admin-teste',
  forumUserId: 1,
  isStaff: true,
  isOwner: false,
};

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: Race } = await import('../db/races/races');
  const { default: Row } = await import('../db/hybridMatrix/hybridRows');
  const { default: Cls } = await import('../db/classes/classes');
  const { default: Spell } = await import('../db/spells/spells');
  const { default: User } = await import('../db/users/users');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Roll } = await import('../db/playerProgress/creationRolls');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const svc = await import('../services/creation.service');

  const cleanup = async () => {
    const ps = await Player.find({ description: MARK }).select('_id').lean();
    for (const p of ps) {
      await Event.deleteMany({ playerId: p._id });
      await Roll.deleteMany({ playerId: p._id });
      await Audit.deleteMany({ playerId: p._id });
    }
    await Player.deleteMany({ description: MARK });
    await Race.deleteMany({ slug: { $in: SLUGS } });
    await Row.deleteMany({ race: { $in: SLUGS } });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.on(sig, () => {
      void cleanup().finally(() => process.exit(130));
    });
  }
  await cleanup();

  const owner = await User.findOne({ forumUserId: { $exists: true } })
    .select('username forumUserId')
    .lean<{ username: string; forumUserId: number }>();
  assert.ok(owner, 'precisa de uma conta do fórum para ser dona');
  const player = {
    username: owner.username,
    forumUserId: owner.forumUserId,
    isStaff: false,
    isOwner: true,
  };
  const mage = await Cls.findOne({ slug: 'mago-branco' }).select('_id').lean();
  assert.ok(mage);

  // ── Invented fixtures ──
  const trait = (name: string) => ({ name, description: `Texto de ${name}.` });
  const speed = (m: number) => `Seu deslocamento base é de ${m} metros.`;
  const mix = await Race.create({
    name: 'Zz Mistura',
    slug: 'zz-hyb-mix',
    speed: speed(9),
    choiceRules: [
      { kind: 'dominantBlood', name: 'Sangue' },
      { kind: 'hybridHeritage', name: 'Herança' },
    ],
  });
  await Race.create({
    name: 'Zz Alfa',
    slug: 'zz-hyb-alfa',
    managed: true,
    speed: speed(7),
    maturity: 'Adultos aos 20.',
    longevity: 'Vivem 90 anos.',
    traits: [trait('Faro')],
    subraces: [
      {
        name: 'Um',
        slug: 'um',
        abilityBonusOverride: 'CON+2, LIVRE+1',
        traits: [trait('Salto')],
      },
    ],
  });
  await Race.create({
    name: 'Zz Beta',
    slug: 'zz-hyb-beta',
    managed: true,
    speed: speed(9),
    subraces: [
      {
        name: 'Dois',
        slug: 'dois',
        abilityBonusOverride: 'DES+1, SAB+1, LIVRE+1',
        traits: [
          trait('Estudo'),
          trait('Canto'),
          trait('Casco'),
          trait('Raro'),
        ],
      },
    ],
  });
  await Race.create({
    name: 'Zz Gama',
    slug: 'zz-hyb-gama',
    managed: true,
    subraces: [{ name: 'Três', slug: 'tres', traits: [trait('Dom')] }],
  });
  const rows = [
    ['zz-hyb-alfa', undefined, 'Faro', 'C', 'yes', {}],
    ['zz-hyb-alfa', 'um', 'Salto', 'C', 'no', {}],
    ['zz-hyb-beta', 'dois', 'Estudo', 'C', 'no', { grants: 'pericias:1' }],
    ['zz-hyb-beta', 'dois', 'Canto', 'C', 'no', {}],
    ['zz-hyb-beta', 'dois', 'Casco', 'S', 'no', {}],
    ['zz-hyb-beta', 'dois', 'Raro', 'R', 'no', {}],
    ['zz-hyb-gama', 'tres', 'Dom', 'R', 'no', { grants: 'fixa:Medicina' }],
  ] as const;
  await Row.insertMany(
    rows.map(([race, subrace, name, cls, strong, extra], i) => ({
      id: `ZZHYB${i}`,
      race,
      ...(subrace ? { subrace } : {}),
      trait: name,
      cls,
      strong,
      ...extra,
    }))
  );

  const salto = { race: 'zz-hyb-alfa', subrace: 'um', name: 'Salto' };
  const beta = (name: string) => ({
    race: 'zz-hyb-beta',
    subrace: 'dois',
    name,
  });
  const dom = { race: 'zz-hyb-gama', subrace: 'tres', name: 'Dom' };
  const choice = {
    parents: ['zz-hyb-alfa', 'zz-hyb-beta'],
    dominantParent: 'zz-hyb-alfa',
    parentChoices: {
      'zz-hyb-alfa': { subrace: 'um' },
      'zz-hyb-beta': { subrace: 'dois' },
    },
    hybridTraits: [beta('Estudo'), salto],
  };

  const blank = async () => {
    const made = await svc.createBlankSheet(owner.forumUserId, admin);
    // The origin roll has its own suite (crossEvolution.db.test.ts).
    await Player.updateOne(
      { _id: made.id },
      { $set: { description: MARK }, $unset: { 'creation.originRoll': '' } }
    );
    return made.id;
  };
  const raw = async (id: string) =>
    (await Player.findById(id).lean()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const refuses = (fn: () => Promise<unknown>, pattern: RegExp) =>
    assert.rejects(fn, (error: Error) => pattern.test(error.message));
  const mixFields = (raceChoice: object) => ({
    fields: { raceId: String(mix._id), raceChoice },
  });

  // ── Dormant ──
  let legacy = '';
  await test('dormant: a player cannot pick Mestiço, the staff can', async () => {
    const id = await blank();
    await refuses(() => svc.saveDraft(id, mixFields({}), player), /pausado/i);
    assert.equal((await raw(id)).raceId ?? null, null);
    await svc.saveDraft(id, mixFields({ parents: choice.parents }), admin);
    legacy = id;
  });
  await test('dormant: a stored choice survives the owner saving', async () => {
    const before = (await raw(legacy)).raceChoice;
    await svc.saveDraft(
      legacy,
      {
        fields: {
          name: 'Zz Antiga',
          raceId: String(mix._id),
          raceChoice: before,
        },
      },
      player
    );
    const s = await raw(legacy);
    assert.deepEqual(s.raceChoice, before);
    assert.equal(s.name, 'Zz Antiga');
    assert.deepEqual(s.combat.speed, { walk: 9 });
    const view = await svc.getCreation(legacy, player);
    assert.equal(view.context.hybrid, undefined);
  });

  // ── Activate the fixture only ──
  await Race.updateOne(
    { slug: 'zz-hyb-mix' },
    { $set: { managed: true, 'choiceRules.1.points': 2 } }
  );

  let id = '';
  await test('active: the client gets cost and eligibility, never the matrix', async () => {
    id = await blank();
    await svc.saveDraft(
      id,
      {
        fields: {
          ...mixFields(choice).fields,
          classId: String(mage._id),
        },
        creation: { method: 'standardArray' },
      },
      player
    );
    const view = await svc.getCreation(id, player);
    const hybrid = view.context.hybrid!;
    assert.equal(hybrid.spent, 2);
    assert.equal(hybrid.offers.find((o) => o.ref.name === 'Casco')?.cost, 2);
    assert.ok(hybrid.offers.find((o) => o.ref.name === 'Raro')?.blocked);
    assert.doesNotMatch(
      JSON.stringify(view.context),
      /"(cls|strong|flags|optionSpeed|onlySubraces)"|ZZHYB/
    );
    assert.equal(view.player?.lineage?.hybridPicked, 2);
    assert.equal(view.player?.lineage?.maturity, 'Adultos aos 20.');
    assert.equal(view.player?.lineage?.longevity, 'Vivem 90 anos.');
    assert.deepEqual((await raw(id)).combat.speed, { walk: 7 });
  });
  await test('active: the player cannot break the budget or buy restricted', async () => {
    for (const hybridTraits of [[beta('Casco'), salto], [beta('Raro')]]) {
      await refuses(
        () => svc.saveDraft(id, mixFields({ ...choice, hybridTraits }), player),
        /limite|Restrita/
      );
    }
  });
  await test('active: staff purchases outside the rules become grants', async () => {
    const other = await blank();
    await svc.saveDraft(
      other,
      mixFields({ ...choice, hybridTraits: [beta('Casco'), salto, dom] }),
      admin
    );
    const saved = (await raw(other)).raceChoice;
    assert.deepEqual(saved.hybridTraits, [beta('Casco')]);
    assert.deepEqual(saved.staffTraits, [salto, dom]);
    await svc.saveDraft(other, mixFields(saved), player);
    assert.deepEqual((await raw(other)).raceChoice, saved);
  });
  await test('active: the staff creates a ready sheet with Mestiço', async () => {
    const players = await import('../services/player.service');
    await players.createPlayer(
      {
        name: 'Zz Pronta',
        slug: 'zz-hyb-pronta',
        class: 'Mago Branco',
        gender: 'Feminino',
        description: MARK,
        raceId: String(mix._id),
        raceChoice: { ...choice, hybridTraits: [beta('Raro')] },
      } as never,
      admin
    );
    const made = await Player.findOne({
      description: MARK,
      name: 'Zz Pronta',
    }).lean<{ raceChoice?: { staffTraits?: unknown[] } }>();
    assert.deepEqual(made?.raceChoice?.staffTraits, [beta('Raro')]);
  });
  await test('active: editing raceChoice keeps creation.grants', async () => {
    await svc.saveDraft(id, { grants: { skills: ['Religião'] } }, player);
    await svc.saveDraft(
      id,
      mixFields({ ...choice, hybridTraits: [beta('Estudo'), beta('Canto')] }),
      player
    );
    const s = await raw(id);
    assert.deepEqual(s.creation.grants.skills, ['Religião']);
    assert.ok(
      s.proficiencies.skills.some(
        (k: { name: string }) => k.name === 'Religião'
      )
    );
  });
  await test('active: staff grants survive the owner saving and submitting', async () => {
    const stored = (await raw(id)).raceChoice;
    await svc.saveDraft(
      id,
      mixFields({ ...stored, staffTraits: [dom] }),
      admin
    );
    const plain = { ...(await raw(id)).raceChoice };
    delete plain.staffTraits;
    for (const sent of [plain, { ...plain, staffTraits: [] }]) {
      await svc.saveDraft(id, mixFields(sent), player);
      assert.deepEqual((await raw(id)).raceChoice.staffTraits, [dom]);
    }
    assert.ok(
      (await raw(id)).proficiencies.skills.some(
        (k: { name: string }) => k.name === 'Medicina'
      )
    );
  });
  await test('active: staff speed survives the owner saving; owner cannot set it', async () => {
    await svc.saveDraft(
      id,
      { creation: { staffSpeed: { fly: 6, walk: 11 } } },
      admin
    );
    await refuses(
      () => svc.saveDraft(id, { creation: { staffSpeed: {} } }, player),
      /staff/i
    );
    await svc.saveDraft(id, { fields: { name: 'Zz Mestiça' } }, player);
    const s = await raw(id);
    assert.deepEqual(s.combat.speed, { walk: 11, fly: 6 });
    assert.deepEqual(s.creation.staffSpeed, { walk: 11, fly: 6 });
    const view = await svc.getCreation(id, player);
    assert.match(view.player?.lineage?.speed ?? '', /11 metros/);
  });
  await test('active: the owner completes and submits, keeping the grants', async () => {
    await svc.saveDraft(
      id,
      {
        creation: {
          method: 'standardArray',
          base: { str: 8, dex: 12, con: 14, int: 10, wis: 15, cha: 13 },
          racialPicks: ['dex', 'cha'],
          extraLanguage: 'Élfico',
        },
      },
      player
    );
    const klass = (await svc.getCreation(id, player)).context.klass!;
    const spells = await Spell.find({ classIds: mage._id })
      .select('circle')
      .lean<{ _id: unknown; circle: number }[]>();
    const spellRefs = [
      ...spells.filter((s) => s.circle === 0).slice(0, klass.cantripsKnown),
      ...spells.filter((s) => s.circle === 1).slice(0, klass.preparedLimit),
    ].map((s) => ({ spellId: String(s._id) }));
    await svc.saveDraft(
      id,
      {
        skills: klass.skills.list.slice(0, 2),
        fields: { playerSpellcasting: { spellRefs } },
        creation: {
          featureChoices: klass.featureChoices.map((f) => f.options[0]),
          featurePicks: klass.featurePicks.map((p) => ({
            feature: p.feature,
            value: p.options[0],
          })),
        },
      },
      player
    );
    const result = await svc.submitSheet(id, player);
    assert.equal(result.status, 'submitted');
    const s = await raw(id);
    assert.deepEqual(s.raceChoice.staffTraits, [dom]);
    assert.equal(s.playerStats.con.raceBonus, 1);
    assert.equal(s.playerStats.dex.raceBonus, 1);
    assert.equal(s.playerStats.cha.raceBonus, 1);
    assert.deepEqual(s.creation.grants.skills, ['Religião']);
  });
  await test('active: the builder gets only the rows of the chosen origins', async () => {
    const sheet = await blank();
    await svc.saveDraft(sheet, mixFields(choice), player);
    const races = (list: { race: string }[]) =>
      [...new Set(list.map((r) => r.race))].sort();
    const stored = await svc.getHybridBuilderRows(sheet, player);
    assert.deepEqual(races(stored.rows), choice.parents);
    assert.ok(stored.classified.includes('zz-hyb-gama'));
    const asked = await svc.getHybridBuilderRows(sheet, player, [
      'zz-hyb-gama',
    ]);
    assert.deepEqual(races(asked.rows), ['zz-hyb-gama']);
  });
  await test('active: the staff removes a grant', async () => {
    const sheet = await blank();
    await svc.saveDraft(sheet, mixFields(choice), admin);
    await svc.saveDraft(
      sheet,
      mixFields({ ...choice, hybridTraits: [salto, beta('Raro')] }),
      admin
    );
    assert.deepEqual((await raw(sheet)).raceChoice.staffTraits, [beta('Raro')]);
    await svc.saveDraft(
      sheet,
      mixFields({ ...choice, hybridTraits: [salto], staffTraits: [] }),
      admin
    );
    assert.equal((await raw(sheet)).raceChoice.staffTraits, undefined);
  });
  await test('active: staff speed on an approved sheet, set and cleared', async () => {
    const { staffEditSheet } = await import('../services/sheetEdit');
    const sheet = await blank();
    await svc.saveDraft(sheet, mixFields(choice), admin);
    await Player.updateOne(
      { _id: sheet },
      { $set: { status: 'approved', 'combat.speed': { walk: 7, swim: 3 } } }
    );
    await staffEditSheet(sheet, { fields: { staffSpeed: { fly: 6 } } }, admin);
    let s = await raw(sheet);
    assert.deepEqual(s.creation.staffSpeed, { fly: 6 });
    assert.deepEqual(s.combat.speed, { walk: 7, swim: 3, fly: 6 });
    assert.deepEqual(s.raceChoice.hybridTraits, choice.hybridTraits);
    await staffEditSheet(sheet, { fields: { staffSpeed: null } }, admin);
    s = await raw(sheet);
    assert.equal(s.creation.staffSpeed, undefined);
    assert.deepEqual(s.combat.speed, { walk: 7, swim: 3 });
  });
  await test('active: removing a skill grant keeps the other group in place', async () => {
    await Row.updateOne(
      { race: 'zz-hyb-alfa', trait: 'Salto' },
      { $set: { grants: 'pericias:1(Atletismo|Furtividade)' } }
    );
    const sheet = await blank();
    const both = { ...choice, hybridTraits: [beta('Estudo'), salto] };
    await svc.saveDraft(sheet, mixFields(both), player);
    await svc.saveDraft(
      sheet,
      { grants: { skills: ['Religião', 'Atletismo'] } },
      player
    );
    await svc.saveDraft(
      sheet,
      mixFields({ ...both, hybridTraits: [salto] }),
      player
    );
    assert.deepEqual((await raw(sheet)).creation.grants.skills, ['Atletismo']);
    // A list that changed under a stored pick is a pending item, not a save.
    await Row.updateOne(
      { race: 'zz-hyb-alfa', trait: 'Salto' },
      { $set: { grants: 'pericias:1(Furtividade)' } }
    );
    const view = await svc.getCreation(sheet, player);
    assert.ok(
      view.issues.some((i) => i.step === 'pericias' && i.kind === 'required')
    );
    await svc.saveDraft(sheet, { grants: { skills: [] } }, player);
  });
  await test('active: the older choice is not lost when the owner saves', async () => {
    const before = (await raw(legacy)).raceChoice;
    await svc.saveDraft(
      legacy,
      { fields: { subtitle: 'Depois', raceChoice: before } },
      player
    );
    assert.deepEqual((await raw(legacy)).raceChoice, before);
  });

  await cleanup();
  assert.equal(await Player.countDocuments({ description: MARK }), 0);
  assert.equal(await Race.countDocuments({ slug: { $in: SLUGS } }), 0);
  assert.equal(await Row.countDocuments({ race: { $in: SLUGS } }), 0);
  console.log(`\n${passed} ok`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => process.exit(process.exitCode ?? 0));
