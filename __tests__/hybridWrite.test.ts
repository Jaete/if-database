/**
 * The write side of the sheet for the point-based heritage, with the database
 * calls replaced by stubs that only record what would be written. Everything
 * is INVENTED: `npm run test:hybrid`.
 */
import assert from 'node:assert/strict';
import PlayerModel from '../db/players/players';
import RaceModel from '../db/races/races';
import SheetAuditModel from '../db/sheetAudit/sheetAudits';
import { pickWritablePlayerFields } from '../db/players/publicFields';
import { dropGrant } from '../lib/hybrid/builder';
import {
  applyStaffSpeed,
  parseStaffSpeed,
  staffSpeedChange,
} from '../lib/staffSpeed';
import { saveDraft } from '../services/creation.service';
import { prepareSheetLinksWrite } from '../services/playerSheetLinks.service';
import { sanitizeRaceChoice } from '../services/raceLineage';
import { listAudit } from '../services/sheetAudit';
import { staffEditSheet } from '../services/sheetEdit';
import { getSheetHeritage } from '../services/sheetHeritage.service';
import { planStaffSpeed } from '../services/sheetSpeed.service';

type Doc = Record<string, unknown>;

/** Just enough of a query for the services under test. */
const query = (value: unknown) => {
  const q = {
    select: () => q,
    sort: () => q,
    limit: () => q,
    lean: async () => value,
    then: (ok: (v: unknown) => unknown, fail?: (e: unknown) => unknown) =>
      Promise.resolve(value).then(ok, fail),
  };
  return q;
};
const stub = (model: object, name: string, fn: unknown) => {
  (model as Doc)[name] = fn;
};

const ID = 'a'.repeat(24);
const RACE_ID = 'b'.repeat(24);
const MIX_ID = 'c'.repeat(24);

const choice = {
  parents: ['alfa', 'beta'],
  dominantParent: 'alfa',
  parentChoices: { alfa: { subrace: 'um' }, beta: { subrace: 'dois' } },
  hybridTraits: [{ race: 'beta', subrace: 'dois', name: 'A' }],
  staffTraits: [{ race: 'gama', subrace: 'tres', name: 'Dom' }],
  traitOptions: [
    { ref: { race: 'beta', subrace: 'dois', name: 'A' }, option: 'x' },
  ],
};

let stored: Doc = {};
let writes: Doc[] = [];
let raceDocs: Doc[] = [];

stub(PlayerModel, 'findById', () => query(stored));
stub(PlayerModel, 'findOneAndUpdate', (_filter: Doc, update: Doc) => {
  writes.push(update);
  return query(null);
});
stub(PlayerModel, 'updateOne', async (_filter: Doc, update: Doc) => {
  writes.push(update);
  return { matchedCount: 0 };
});
stub(RaceModel, 'find', () => query(raceDocs));
stub(RaceModel, 'findById', () => query({ name: 'Zz', unique: false }));

const sheet = (more: Doc = {}): Doc => ({
  _id: ID,
  status: 'approved',
  level: 1,
  raceChoice: choice,
  combat: { speed: { walk: 9, swim: 4 }, hp: { value: 8 } },
  creation: { staffSpeed: { fly: 6 } },
  ...more,
});
const actor = { username: 'staff-teste', isStaff: true, isOwner: false };

/** Every key a write touches, dot paths included. */
const touched = () =>
  writes.flatMap((w) =>
    [w.$set, w.$unset].flatMap((part) => Object.keys((part as Doc) ?? {}))
  );
const untouched = /^(raceChoice|raceId|creation)(\.|$)/;

/** The staff save stops at the missing document, after the write. */
const save = async (fields: Doc) => {
  writes = [];
  await assert.rejects(
    () => staffEditSheet(ID, { fields }, actor),
    /não encontrada/
  );
};

let passed = 0;
const test = async (name: string, fn: () => unknown) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

async function main() {
  await test('staff speed: validation', () => {
    assert.deepEqual(parseStaffSpeed({ fly: '6', walk: 0 }), {
      ok: true,
      speed: { walk: 0, fly: 6 },
    });
    for (const empty of [null, {}]) {
      assert.deepEqual(parseStaffSpeed(empty), { ok: true, speed: null });
    }
    for (const bad of ['9', [], { walk: -1 }, { fly: 'muito' }]) {
      assert.deepEqual(parseStaffSpeed(bad), { ok: false });
    }
  });

  await test('staff speed: only the changed modes are rewritten', () => {
    const current = { walk: 12, swim: 4, fly: 6 };
    assert.deepEqual(applyStaffSpeed(current, { walk: 9 }, { fly: 6 }, null), {
      walk: 12,
      swim: 4,
    });
    assert.deepEqual(
      applyStaffSpeed(current, { walk: 9, fly: 8 }, { fly: 6 }, { fly: 8 }),
      { walk: 12, swim: 4, fly: 8 }
    );
    assert.deepEqual(applyStaffSpeed(undefined, { walk: 9 }, null, null), {
      walk: 9,
    });
    // The race has a speed but no flight: the staff's flight goes.
    assert.equal(
      applyStaffSpeed({ fly: 6 }, { walk: 9 }, { fly: 6 }, null),
      undefined
    );
    assert.equal(
      applyStaffSpeed({ fly: 6 }, {}, { fly: 6 }, { fly: 0 }),
      undefined
    );
  });

  await test('staff speed: clearing keeps what nothing can replace', () => {
    assert.deepEqual(applyStaffSpeed({ walk: 7 }, {}, { walk: 15 }, null), {
      walk: 7,
    });
    assert.deepEqual(applyStaffSpeed({ fly: 6 }, {}, { fly: 6 }, null), {
      fly: 6,
    });
    // Typed over the staff number: not theirs any more.
    assert.deepEqual(
      applyStaffSpeed({ walk: 9, fly: 3 }, { walk: 9 }, { fly: 6 }, null),
      { walk: 9, fly: 3 }
    );
  });

  await test('staff speed: a speed stored as text is not thrown away', () => {
    assert.equal(applyStaffSpeed('9 m', {}, { fly: 6 }, null), '9 m');
    assert.equal(
      applyStaffSpeed('9 m', { walk: 9 }, { walk: 11 }, null),
      '9 m'
    );
    assert.deepEqual(applyStaffSpeed('9 m', { fly: 6 }, null, { fly: 6 }), {
      walk: 9,
      fly: 6,
    });
    const long = '9 metros; 12 metros voando';
    assert.deepEqual(applyStaffSpeed(long, { walk: 11 }, null, { walk: 11 }), {
      walk: 11,
      fly: 12,
      note: long,
    });
  });

  await test('heritage read: only the staff gets the speed of any race', async () => {
    stored = sheet({ raceId: undefined, raceChoice: undefined });
    const read = (isStaff: boolean, isOwner: boolean) =>
      getSheetHeritage(ID, {
        username: 'zz',
        forumUserId: 1,
        isStaff,
        isOwner,
      });
    assert.deepEqual(await read(true, false), {
      heritage: null,
      staffSpeed: { fly: 6 },
    });
    assert.deepEqual(await read(false, true), { heritage: null });
    await assert.rejects(() => read(false, false), /Sem permissão/);
  });

  await test('staff save of other fields leaves the choice and the speed alone', async () => {
    stored = sheet();
    await save({ name: 'Zz Nova', combat: stored.combat });
    assert.equal(writes.length, 1);
    assert.deepEqual(
      touched().filter((key) => untouched.test(key)),
      []
    );
    const set = writes[0].$set as Doc;
    assert.deepEqual((set.combat as Doc).speed, { walk: 9, swim: 4 });
  });

  await test('staff save: speed goes to creation and to combat.speed', async () => {
    stored = sheet();
    await save({ staffSpeed: { walk: 11, fly: 6 } });
    assert.deepEqual(writes[0].$set, {
      'creation.staffSpeed': { walk: 11, fly: 6 },
      'combat.speed': { walk: 11, swim: 4 },
    });
  });

  await test('staff save: combat in the same save carries the speed', async () => {
    stored = sheet();
    await save({ staffSpeed: { fly: 8 }, combat: stored.combat });
    const set = writes[0].$set as Doc;
    assert.ok(!('combat.speed' in set));
    assert.deepEqual(set.combat, {
      speed: { walk: 9, swim: 4, fly: 8 },
      hp: { value: 8 },
    });
  });

  await test('staff save: clearing removes the field and the modes it set', async () => {
    stored = sheet({
      raceId: RACE_ID,
      raceChoice: {},
      combat: { speed: { walk: 9, fly: 6 } },
    });
    raceDocs = [
      {
        _id: RACE_ID,
        name: 'Zz Pura',
        slug: 'zz-pura',
        speed: 'Seu deslocamento base é de 9 metros.',
      },
    ];
    await save({ staffSpeed: null });
    assert.deepEqual(writes[0].$unset, { 'creation.staffSpeed': '' });
    assert.deepEqual(writes[0].$set, { 'combat.speed': { walk: 9 } });
    raceDocs = [];
  });

  await test('staff save: clearing with no race speed keeps the number', async () => {
    stored = sheet({ combat: { speed: { walk: 9, fly: 6 } } });
    await save({ staffSpeed: null });
    assert.deepEqual(writes[0].$unset, { 'creation.staffSpeed': '' });
    assert.deepEqual((writes[0].$set as Doc)['combat.speed'], {
      walk: 9,
      fly: 6,
    });
  });

  await test('staff save: an unchanged speed writes nothing', async () => {
    stored = sheet();
    writes = [];
    assert.equal(await planStaffSpeed(stored, {}, { fly: 6 }), null);
  });

  await test('staff save: clearing goes back to the number of the race', async () => {
    stored = sheet({
      raceId: RACE_ID,
      raceChoice: {},
      combat: { speed: { walk: 15 } },
      creation: { staffSpeed: { walk: 15 } },
    });
    raceDocs = [
      {
        _id: RACE_ID,
        name: 'Zz Pura',
        slug: 'zz-pura',
        speed: 'Seu deslocamento base é de 9 metros.',
      },
    ];
    const plan = await planStaffSpeed(stored, {}, null);
    assert.deepEqual(plan?.set, { 'combat.speed': { walk: 9 } });
    raceDocs = [];
  });

  await test('owner draft save leaves the choice and the speed alone', async () => {
    stored = sheet({ status: 'draft' });
    writes = [];
    await assert.rejects(
      () =>
        saveDraft(
          ID,
          { fields: { subtitle: 'Zz' } },
          {
            username: 'dona',
            forumUserId: 1,
            isStaff: false,
            isOwner: true,
          }
        ),
      /mudou de estado/
    );
    assert.deepEqual(writes[0], { $set: { subtitle: 'Zz' } });
  });

  await test('race switch: the owner loses the staff speed, the staff keeps it', async () => {
    for (const isStaff of [false, true]) {
      stored = sheet({ status: 'draft', raceId: RACE_ID, raceChoice: {} });
      writes = [];
      await assert.rejects(
        () =>
          saveDraft(
            ID,
            { fields: { raceId: null } },
            { username: 'zz', forumUserId: 1, isStaff, isOwner: !isStaff }
          ),
        /aprovada|mudou de estado/
      );
      const unset = (writes[0].$unset ?? {}) as Doc;
      assert.equal('creation.staffSpeed' in unset, !isStaff);
    }
  });

  await test('staff speed: a taken single race is a conflict', async () => {
    stored = sheet();
    raceDocs = [
      { _id: RACE_ID, name: 'Zz Rara', slug: 'zz-rara', unique: true },
    ];
    stub(RaceModel, 'findById', () => query(raceDocs[0]));
    stub(PlayerModel, 'find', () =>
      query([{ _id: MIX_ID, name: 'Zz Outra', raceId: RACE_ID }])
    );
    await assert.rejects(
      () => planStaffSpeed(stored, { raceId: RACE_ID }, { fly: 8 }),
      { name: 'UniqueConflictError' }
    );
    stub(RaceModel, 'findById', () => query({ name: 'Zz', unique: false }));
    raceDocs = [];
  });

  await test('generic writes never carry the creation state', () => {
    assert.deepEqual(
      pickWritablePlayerFields({ creation: {}, staffSpeed: { walk: 1 } }),
      {}
    );
  });

  await test('a choice sent back keeps every part of it', () => {
    const race = (slug: string, more: object) => ({
      id: slug,
      slug,
      name: slug,
      traits: [],
      subraces: [],
      evolutions: [],
      images: [],
      ...more,
    });
    const trait = (name: string) => ({
      name,
      description: 'Escolha na criação.',
      options: [{ name: 'x', description: 'x' }],
    });
    const mixed = race('mistura', {
      choiceRules: [
        { kind: 'dominantBlood', name: 'Sangue' },
        { kind: 'hybridHeritage', name: 'Herança', count: 2, points: 2 },
      ],
    });
    const bySlug = new Map(
      [
        race('alfa', { subraces: [{ slug: 'um', name: 'Um', traits: [] }] }),
        race('beta', {
          subraces: [{ slug: 'dois', name: 'Dois', traits: [trait('A')] }],
        }),
        race('gama', {
          subraces: [{ slug: 'tres', name: 'Três', traits: [trait('Dom')] }],
        }),
      ].map((r) => [r.slug, r])
    );
    const out = sanitizeRaceChoice(mixed as never, choice, bySlug as never, {
      stored: choice,
    });
    assert.deepEqual(out.parentChoices, choice.parentChoices);
    assert.deepEqual(out.hybridTraits, choice.hybridTraits);
    assert.deepEqual(out.staffTraits, choice.staffTraits);
  });

  await test('three origins are refused, for the staff too', async () => {
    const origin = (slug: string) => ({ _id: slug, slug, name: slug });
    raceDocs = [
      {
        _id: MIX_ID,
        name: 'Zz Mistura',
        slug: 'zz-mistura',
        choiceRules: [
          { kind: 'dominantBlood', name: 'Sangue' },
          { kind: 'hybridHeritage', name: 'Herança', count: 2 },
        ],
      },
      ...['alfa', 'beta', 'gama'].map(origin),
    ];
    await assert.rejects(
      () =>
        prepareSheetLinksWrite(
          { raceId: MIX_ID, raceChoice: {} },
          { raceChoice: { parents: ['alfa', 'beta', 'gama'] } },
          { isStaff: true }
        ),
      /duas origens/
    );
    raceDocs = [];
  });

  await test('revoking a grant keeps the purchase', () => {
    const released = choice.hybridTraits[0];
    const out = dropGrant({ ...choice, staffTraits: [released] }, released);
    assert.deepEqual(out.staffTraits, []);
    assert.deepEqual(out.hybridTraits, choice.hybridTraits);
  });

  await test('audit: the staff speed is for owner and staff only', async () => {
    const change = staffSpeedChange({ fly: 6 }, { walk: 11 });
    assert.equal(change.before, 'voo 6 m');
    assert.equal(change.after, 'terra 11 m');
    stored = { status: 'approved' };
    const at = new Date();
    stub(SheetAuditModel, 'find', () =>
      query([
        {
          _id: ID,
          actor: { username: 'x' },
          via: 'embed-edit',
          at,
          lastAt: at,
          changes: [change],
        },
      ])
    );
    const read = async (isStaff: boolean) =>
      (await listAudit(ID, { isOwner: false, isStaff })).entries[0].changes;
    assert.equal((await read(true))[0].label, change.label);
    assert.deepEqual(await read(false), []);
  });

  console.log(`\n${passed} ok`);
}

void main();
