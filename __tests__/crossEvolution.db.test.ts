/**
 * Origin roll and cross-race evolution against the REAL database, only on
 * temporary sheets (marked `description: 'zz-origin-test'`) and a made-up
 * evolution (slug `zz-test-evolution`), all deleted before and after. Run with
 * `npm run test:origin:db`; without ALLOW_DB_TESTS=1 it refuses.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { connectDB } from '../lib/db';
import { originBySlug } from '../lib/originCities';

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

const MARK = 'zz-origin-test';
const SLUG = 'zz-test-evolution';
// Not the real trigger, so a loaded record never collides with this one.
const FACE = 9;
const CITY = 'talassyr';
const admin = {
  username: 'admin-teste',
  forumUserId: 1,
  isStaff: true,
  isOwner: false,
};

async function main() {
  await connectDB();
  const { default: Player } = await import('../db/players/players');
  const { default: User } = await import('../db/users/users');
  const { default: Evolution } =
    await import('../db/crossEvolutions/crossEvolutions');
  const { default: Event } = await import('../db/playerProgress/playerEvents');
  const { default: Roll } = await import('../db/playerProgress/creationRolls');
  const { default: Audit } = await import('../db/sheetAudit/sheetAudits');
  const svc = await import('../services/creation.service');
  const players = await import('../services/player.service');
  const { staffEditSheet } = await import('../services/sheetEdit');
  const { listAudit } = await import('../services/sheetAudit');
  const { redactPlayer } = await import('../db/players/redact');
  const { CreationError } = svc;

  const cleanup = async () => {
    const ps = await Player.find({ description: MARK }).select('_id').lean();
    for (const p of ps) {
      await Event.deleteMany({ playerId: p._id });
      await Roll.deleteMany({ playerId: p._id });
      await Audit.deleteMany({ playerId: p._id });
    }
    await Player.deleteMany({ description: MARK });
    await Evolution.deleteMany({ slug: SLUG });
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

  await Evolution.create({
    slug: SLUG,
    name: 'Zz Evolução',
    facts: [{ label: 'Teste', value: 'Fictícia' }],
    traits: [{ name: 'Zz Traço', description: 'Fictício.' }],
    abilityBonusOverride: 'FOR+3, SAB+2',
    unarmedDice: '1d8',
    trigger: { origin: CITY, sex: 'F' },
  });

  const blank = async () => {
    const made = await svc.createBlankSheet(owner.forumUserId, admin);
    await Player.updateOne({ _id: made.id }, { $set: { description: MARK } });
    return made.id;
  };
  const raw = async (id: string) =>
    (await Player.findById(id).lean()) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const refuses = async (fn: () => Promise<unknown>, status: number) => {
    try {
      await fn();
    } catch (error) {
      assert.ok(error instanceof CreationError, `inesperado: ${error}`);
      assert.equal(error.status, status, error.message);
      return error;
    }
    assert.fail('devia ter sido recusado');
  };
  const female = async () => {
    const id = await blank();
    await svc.saveDraft(id, { fields: { sex: 'F' } }, player);
    return id;
  };
  /** A sheet whose roll came out as the test trigger. */
  const offered = async () => {
    const id = await female();
    await Roll.create({
      rollId: `zz-${id}`,
      playerId: id,
      kind: 'origin',
      sets: [[FACE]],
      sums: [FACE],
      sex: 'F',
      outcome: CITY,
      byUsername: player.username,
      byForumUserId: player.forumUserId,
      at: new Date(),
    });
    await svc.rollOrigin(id, player);
    return id;
  };
  const withAttributes = (id: string) =>
    svc
      .saveDraft(id, { creation: { method: 'standardArray' } }, player)
      .then(() =>
        svc.saveDraft(
          id,
          {
            creation: {
              base: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
            },
          },
          player
        )
      );

  await test('a new sheet rolls; the roll needs the sex', async () => {
    const id = await blank();
    assert.equal((await raw(id)).creation.originRoll, true);
    await refuses(() => svc.rollOrigin(id, player), 409);
    const view = await svc.getCreation(id, player);
    assert.ok(view.issues.some((i) => i.step === 'origem'));
    assert.equal(view.origin.required, true);
  });

  await test('concurrent rolls give one result; retrying repeats it', async () => {
    const id = await female();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => svc.rollOrigin(id, player))
    );
    assert.equal(
      await Roll.countDocuments({ playerId: id, kind: 'origin' }),
      1
    );
    const city = (await raw(id)).originCity;
    assert.equal(city.by, 'roll');
    assert.ok(originBySlug(city.slug));
    for (const r of results) assert.equal(r.origin.city?.slug, city.slug);
    const again = await svc.rollOrigin(id, player);
    assert.equal(again.origin.roll?.rollId, results[0].origin.roll?.rollId);
  });

  await test('choosing: the nine cities only, no offer even for a female', async () => {
    const id = await female();
    for (const slug of ['ilha-das-amazonas', 'andarilho', 'nada', undefined]) {
      await refuses(() => svc.chooseOrigin(id, { slug }, player), 400);
    }
    const view = await svc.chooseOrigin(id, { slug: CITY }, player);
    assert.deepEqual((await raw(id)).originCity, { slug: CITY, by: 'choice' });
    assert.equal(view.origin.city?.by, 'choice');
    assert.equal(view.origin.offer, null);
    assert.equal(view.origin.pending, false);
    assert.ok(!view.issues.some((i) => i.step === 'origem'));
    await refuses(() => svc.answerEvolution(id, { accept: true }, player), 409);
    // The same city is a retry; another one, or the die, is refused.
    await svc.chooseOrigin(id, { slug: CITY }, player);
    await refuses(() => svc.chooseOrigin(id, { slug: 'luvret' }, player), 409);
    await refuses(() => svc.rollOrigin(id, player), 409);
    assert.equal(
      await Roll.countDocuments({ playerId: id, kind: 'origin' }),
      0
    );
  });

  await test('choosing needs no sex and does not lock it', async () => {
    const id = await blank();
    await svc.chooseOrigin(id, { slug: CITY }, player);
    assert.equal((await raw(id)).status, 'draft');
    await svc.saveDraft(id, { fields: { sex: 'F' } }, player);
    const view = await svc.saveDraft(id, { fields: { sex: 'M' } }, player);
    assert.equal(view.origin.sexLocked, false);
    assert.equal((await raw(id)).sex, 'M');
  });

  await test('after the roll there is no choosing', async () => {
    const id = await offered();
    await refuses(() => svc.chooseOrigin(id, { slug: CITY }, player), 409);
    // Not even when the sheet write of the roll was lost.
    await Player.updateOne({ _id: id }, { $unset: { originCity: '' } });
    await refuses(() => svc.chooseOrigin(id, { slug: CITY }, player), 409);
  });

  await test('a chosen city the staff removed gives no die back', async () => {
    const id = await female();
    await svc.chooseOrigin(id, { slug: CITY }, player);
    await svc.saveDraft(id, { fields: { originCity: null } }, admin);
    await refuses(() => svc.rollOrigin(id, player), 409);
    await refuses(() => svc.chooseOrigin(id, { slug: CITY }, player), 409);
  });

  await test('the sex locks for the player; the staff corrects it', async () => {
    const id = await offered();
    await refuses(
      () => svc.saveDraft(id, { fields: { sex: 'M' } }, player),
      409
    );
    await refuses(
      () => svc.saveDraft(id, { fields: { sex: '' } }, player),
      409
    );
    const same = await svc.saveDraft(id, { fields: { sex: 'F' } }, player);
    assert.equal(same.origin.sexLocked, true);
    const fixed = await svc.saveDraft(id, { fields: { sex: 'M' } }, admin);
    assert.equal(fixed.origin.city?.slug, CITY);
    assert.equal(fixed.origin.offer, null);
    await refuses(() => svc.answerEvolution(id, { accept: true }, player), 409);
  });

  await test('a city the staff removed never comes back', async () => {
    const id = await offered();
    await svc.saveDraft(id, { fields: { sex: 'M' } }, admin);
    const cleared = await svc.saveDraft(
      id,
      { fields: { originCity: null } },
      admin
    );
    assert.equal(cleared.origin.cleared, true);
    assert.ok(!cleared.issues.some((i) => i.step === 'origem'));
    await refuses(() => svc.rollOrigin(id, player), 409);
    const s = await raw(id);
    assert.equal(s.originCity, undefined);
    assert.equal(s.sex, 'M');
    assert.equal((await svc.getCreation(id, player)).origin.offer, null);
  });

  await test('removed on the finished sheet: still no relink', async () => {
    const id = await offered();
    await Player.updateOne(
      { _id: id },
      {
        $set: {
          status: 'approved',
          name: 'Zz Sem origem',
          race: 'Zz',
          class: 'Zz',
          gender: 'F',
        },
      }
    );
    const actor = { username: 'admin-teste', forumUserId: 1, isStaff: true };
    await staffEditSheet(id, { fields: { originCity: null } }, actor);
    const s = await raw(id);
    assert.equal(s.creation.originCleared, true);
    // Back in creation, as a returned sheet.
    await Player.updateOne({ _id: id }, { $set: { status: 'returned' } });
    await refuses(() => svc.rollOrigin(id, player), 409);
    assert.equal((await raw(id)).originCity, undefined);
  });

  await test('a lost sheet write is relinked; a staff sex stays', async () => {
    const id = await offered();
    await Player.updateOne({ _id: id }, { $unset: { originCity: '' } });
    await svc.rollOrigin(id, player);
    assert.deepEqual((await raw(id)).originCity, { slug: CITY, by: 'roll' });
    await Player.updateOne({ _id: id }, { $unset: { originCity: '' } });
    await svc.saveDraft(id, { fields: { sex: 'M' } }, admin);
    await svc.rollOrigin(id, player);
    const s = await raw(id);
    assert.equal(s.originCity.slug, CITY);
    assert.equal(s.sex, 'M');
  });

  await test('an open offer blocks the submission', async () => {
    const id = await offered();
    const view = await svc.getCreation(id, player);
    assert.equal(view.origin.pending, true);
    assert.equal(view.origin.offer?.evolution.slug, SLUG);
    assert.ok(!JSON.stringify(view).includes('trigger'), 'trigger leaked');
    const error = await refuses(() => svc.submitSheet(id, player), 422);
    assert.ok(error.issues?.some((i) => i.step === 'origem'));
  });

  await test('concurrent answers: one wins, final for the player', async () => {
    const id = await offered();
    const done = await Promise.allSettled([
      svc.answerEvolution(id, { accept: true }, player),
      svc.answerEvolution(id, { accept: false }, player),
    ]);
    assert.equal(done.filter((d) => d.status === 'fulfilled').length, 1);
    const stored = (await raw(id)).crossEvolution;
    assert.equal(stored.by, 'offer');
    await refuses(
      () => svc.answerEvolution(id, { accept: stored.slug === null }, player),
      409
    );
    // The same answer again is a retry, not an error.
    await svc.answerEvolution(id, { accept: stored.slug !== null }, player);
    const changed = await svc.answerEvolution(
      id,
      { accept: stored.slug === null },
      admin
    );
    assert.equal(changed.origin.decision?.by, 'staff');
  });

  await test('accepted: own bonus field, HP, traits resolved on read', async () => {
    const id = await offered();
    await withAttributes(id);
    await svc.answerEvolution(id, { accept: true }, player);
    const s = await raw(id);
    assert.equal(s.playerStats.str.evolutionBonus, 3);
    assert.equal(s.playerStats.str.raceBonus, 0);
    assert.equal(s.playerStats.str.total, 18);
    assert.equal(s.playerStats.wis.total, 12);
    assert.equal(s.playerStats.dex.evolutionBonus, undefined);
    assert.equal(s.stats.str, '18');
    assert.ok(!(s.abilities ?? []).some((a: { name: string }) => a.name));
    const read = await players.getPlayerById(id);
    assert.equal(read?.evolution?.unarmedDice, '1d8');
    assert.equal(read?.originCity?.name, 'Talassyr');
    assert.ok(
      read?.abilities?.some(
        (a) => a.source === 'evolution' && a.name === 'Zz Traço'
      )
    );
    assert.ok(!JSON.stringify(read).includes('trigger'));
    // A later save recalculates and keeps both.
    await svc.saveDraft(id, { fields: { subtitle: 'Zz' } }, player);
    const after = await raw(id);
    assert.deepEqual(after.crossEvolution, { slug: SLUG, by: 'offer' });
    assert.equal(after.playerStats.str.total, 18);
  });

  await test('the staff grant survives recalculation', async () => {
    const id = await female();
    await withAttributes(id);
    await svc.saveDraft(id, { fields: { crossEvolution: SLUG } }, admin);
    await svc.saveDraft(id, { fields: { subtitle: 'Zz' } }, player);
    const s = await raw(id);
    assert.deepEqual(s.crossEvolution, { slug: SLUG, by: 'staff' });
    assert.equal(s.playerStats.str.total, 18);
    await svc.saveDraft(id, { fields: { crossEvolution: null } }, admin);
    assert.equal((await raw(id)).playerStats.str.total, 15);
  });

  await test('neither the player nor a generic write sets the fields', async () => {
    const id = await female();
    const forged = {
      originCity: { slug: CITY, by: 'roll' },
      crossEvolution: { slug: SLUG, by: 'offer' },
    };
    await refuses(
      () => svc.saveDraft(id, { fields: { crossEvolution: SLUG } }, player),
      403
    );
    const s = await raw(id);
    await players.updatePlayer(s.slug, forged as never, admin);
    await players.updatePlayerById(id, forged, { isStaff: true });
    const after = await raw(id);
    assert.equal(after.originCity, undefined);
    assert.equal(after.crossEvolution, undefined);
  });

  await test('a refusal is only for the owner and the staff', async () => {
    const id = await offered();
    await svc.answerEvolution(id, { accept: false }, player);
    await Player.updateOne({ _id: id }, { $set: { status: 'submitted' } });
    const read = await players.getPlayerById(id);
    assert.equal(read?.crossEvolution, undefined);
    assert.equal(read?.originCity?.slug, CITY);
    assert.equal(
      (redactPlayer(await raw(id), false) as { crossEvolution?: unknown })
        .crossEvolution,
      undefined
    );
    const own = await svc.getOrigin(id, player);
    assert.equal(own.decision?.status, 'refused');
    await refuses(() => svc.getOrigin(id, { ...player, isOwner: false }), 403);
    const seen = async (isOwner: boolean) =>
      JSON.stringify(
        (await listAudit(id, { isOwner, isStaff: false })).entries
      );
    assert.ok((await seen(true)).includes('Recusada'));
    assert.ok(!(await seen(false)).includes('Recusada'));
    assert.ok(!(await seen(false)).includes('crossEvolution'));
  });

  await test('approved sheet: staff grants and removes; numbers stay', async () => {
    const id = await female();
    await withAttributes(id);
    await Player.updateOne(
      { _id: id },
      {
        $set: {
          status: 'approved',
          name: 'Zz Aprovada',
          race: 'Zz',
          class: 'Zz',
          gender: 'F',
        },
      }
    );
    const actor = { username: 'admin-teste', forumUserId: 1, isStaff: true };
    const granted = await staffEditSheet(
      id,
      { fields: { crossEvolution: SLUG } },
      actor
    );
    assert.equal(granted?.evolution?.slug, SLUG);
    assert.equal((await raw(id)).playerStats.str.total, 15);
    const stats = (await raw(id)).playerStats;
    await staffEditSheet(
      id,
      {
        fields: {
          playerStats: {
            ...stats,
            str: { ...stats.str, evolutionBonus: 3 },
          },
        },
      },
      actor
    );
    assert.equal((await raw(id)).playerStats.str.total, 18);
    // A sheet cut at 20 on creation: the staff's edit lifts the cut.
    await Player.updateOne(
      { _id: id },
      {
        $set: {
          'playerStats.str.base': 18,
          'playerStats.str.capped': true,
          'playerStats.str.total': 20,
        },
      }
    );
    const cut = (await raw(id)).playerStats;
    await staffEditSheet(
      id,
      {
        fields: {
          playerStats: { ...cut, str: { ...cut.str, raceBonus: 1 } },
        },
      },
      actor
    );
    const lifted = await raw(id);
    assert.equal(lifted.playerStats.str.total, 22);
    assert.equal(lifted.playerStats.str.capped, undefined);
    assert.equal(lifted.stats.str, '22');
    await staffEditSheet(id, { fields: { crossEvolution: null } }, actor);
    assert.deepEqual((await raw(id)).crossEvolution, {
      slug: null,
      by: 'staff',
    });
  });

  await cleanup();
  console.log(`\n${passed} testes ok`);
  process.exit(process.exitCode ?? 0);
}

void main();
