/**
 * Faith pool of the Cleric, over the real document.
 * No database: `npx tsx __tests__/faith.test.ts`
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';
import {
  carryFaith,
  faithMaxOf,
  faithToStore,
  faithView,
  type IFaithSource,
} from '../lib/classRules/faith';
import { buildKitSheet } from '../lib/classRules/sheetView';

const dir = path.join(__dirname, '..', 'novas-classes');
const overlay = JSON.parse(
  fs.readFileSync(path.join(dir, 'clerigo.overlay.json'), 'utf8')
) as IClassOverlay;
const built = buildClassDoc(
  fs.readFileSync(path.join(dir, overlay.document!), 'utf8'),
  overlay
);
assert.deepEqual(
  built.issues.filter((i) => i.level === 'error'),
  []
);
const kit = { ...built.kit!, status: 'published' as const };
assert.deepEqual(kit.faith, {
  attribute: 'cha',
  base: 3,
  levelsPerPoint: 2,
  min: 3,
  bonuses: [{ powerId: 'reserva-devocional', amount: 2 }],
});

const cha = (modifier: number) => ({ cha: { modifier } });
const sheet = (
  level: number,
  modifier: number,
  faith?: IFaithSource['faith'],
  techniques: { slotLevel: number; powerId: string }[] = []
): IFaithSource => ({
  level,
  playerStats: cha(modifier),
  faith,
  classPicks: {
    techniques: techniques.map((t) => ({
      ...t,
      acquiredAtLevel: t.slotLevel,
    })),
    choices: [],
  },
});

assert.equal(faithMaxOf(kit, sheet(1, 2)), 5);
assert.equal(faithMaxOf(kit, sheet(6, 3)), 9);
assert.equal(faithMaxOf(kit, sheet(8, 3)), 10);
assert.equal(faithMaxOf(kit, sheet(19, 5)), 17);
assert.equal(faithMaxOf(kit, sheet(1, -2)), 3);

// Reserva Devocional: +2 on top, only while it holds a slot.
const reserve = [{ slotLevel: 13, powerId: 'reserva-devocional' }];
assert.equal(faithMaxOf(kit, sheet(13, 3, undefined, reserve)), 14);
assert.equal(faithMaxOf(kit, sheet(12, 3, undefined, reserve)), 12);
assert.equal(faithMaxOf(kit, sheet(13, -4, undefined, reserve)), 7);
// Learning it gives no current points; taking it out cuts to the new maximum.
assert.deepEqual(
  faithToStore(kit, sheet(13, 3), sheet(13, 3, undefined, reserve)),
  { current: 12 }
);
assert.deepEqual(
  faithToStore(
    kit,
    sheet(13, 3, { current: 14 }, reserve),
    sheet(13, 3, { current: 14 })
  ),
  { current: 12 }
);

// A permanent increase never recovers: 4/8 becomes 4/9.
assert.deepEqual(
  faithToStore(kit, sheet(4, 3, { current: 4 }), sheet(6, 3, { current: 4 })),
  { current: 4 }
);
// A full pool is written before it grows.
assert.deepEqual(faithToStore(kit, sheet(4, 3), sheet(6, 3)), { current: 8 });
assert.deepEqual(faithToStore(kit, sheet(4, 3), sheet(4, 4)), { current: 8 });
// A lower maximum cuts the current value, and it does not come back.
const cut = faithToStore(kit, sheet(6, 3), sheet(6, 1));
assert.deepEqual(cut, { current: 7 });
assert.deepEqual(faithToStore(kit, sheet(6, 1, cut), sheet(6, 3, cut)), {
  current: 7,
});
// Overrides of the staff.
assert.deepEqual(
  faithToStore(kit, sheet(6, 3), sheet(6, 3, { max: 12, dc: 15 })),
  { current: 9, max: 12, dc: 15 }
);
assert.deepEqual(
  faithToStore(kit, sheet(6, 3, { current: 2 }), sheet(6, 3), 30),
  { current: 9 }
);
// Joining the class starts full.
assert.deepEqual(faithToStore(kit, null, sheet(1, 2)), { current: 5 });

// A reopened level holds what does not fit; sealing it again gives it back.
const opened = carryFaith(kit, sheet(6, 3), sheet(5, 3), undefined, true);
assert.deepEqual(opened, { faith: { current: 8 }, held: 1 });
assert.deepEqual(
  carryFaith(kit, sheet(5, 3, opened.faith), sheet(6, 3), opened.held, false),
  { faith: { current: 9 } }
);
// With no level open the excess is gone; spent points stay spent.
assert.deepEqual(carryFaith(kit, sheet(6, 3), sheet(5, 3), undefined, false), {
  faith: { current: 8 },
});
assert.deepEqual(
  carryFaith(kit, sheet(5, 3, { current: 5 }), sheet(6, 3), undefined, false),
  { faith: { current: 5 } }
);

assert.deepEqual(faithView(kit, sheet(8, 3), 3), {
  current: 10,
  max: 10,
  ruleMax: 10,
  dc: 14,
  ruleDc: 14,
});
assert.deepEqual(
  faithView(kit, sheet(8, 3, { current: 40, max: 12, dc: 20 }), 3),
  { current: 12, max: 12, ruleMax: 10, dc: 20, ruleDc: 14 }
);

// A class without the rule shows and stores nothing.
const other = { ...kit, faith: undefined };
assert.equal(faithMaxOf(other, sheet(5, 2)), undefined);
assert.equal(faithView(other, sheet(5, 2), 3), undefined);
assert.equal(faithToStore(other, sheet(5, 2), sheet(6, 2)), undefined);

const view = buildKitSheet(
  { level: 1, playerStats: cha(2), proficiencyBonus: 2 },
  { edition: 2, kit }
);
assert.deepEqual(view?.faith, {
  current: 5,
  max: 5,
  ruleMax: 5,
  dc: 12,
  ruleDc: 12,
});
assert.equal(
  buildKitSheet(
    { level: 1, playerStats: cha(2) },
    { edition: 2, kit: { ...kit, status: 'draft' } }
  )?.faith,
  undefined
);

console.log('faith: ok');
