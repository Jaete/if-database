/**
 * What the Traços Divinos put on a sheet. No database:
 * `npx tsx __tests__/divineGrants.test.ts`.
 */
import assert from 'node:assert/strict';
import { SKILL_GROUPS } from '../components/PlayerSheet/sheetData';
import {
  DIVINE_SLUGS,
  divineGrantsOf,
  divineResistances,
  divineSheetOf,
  divineSkillNumbers,
  divineSwim,
} from '../lib/pantheon/divineGrants';
import { DEITY_ROSTER } from '../lib/pantheon/roster';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const line = (
  level: 0 | 1 | 2 = 0,
  entry?: { staffOverride?: boolean },
  total = 3
) => ({ entry, level, sources: [], total, proficiencyBonus: 2 });

test('every skill named exists on the sheet', () => {
  const known = new Set(SKILL_GROUPS.flatMap((g) => g.skills));
  for (const slug of DIVINE_SLUGS) {
    const { skills, choice } = divineGrantsOf(slug);
    for (const skill of [...Object.keys(skills ?? {}), ...(choice ?? [])]) {
      assert.ok(known.has(skill), `${slug}: ${skill}`);
    }
  }
});

test('every slug is a deity of the Panteão', () => {
  const roster = new Set(
    DEITY_ROSTER.flatMap((group) => group.deities).map((d) =>
      d.name.toLowerCase().replace(/[^a-z]/g, '')
    )
  );
  for (const slug of DIVINE_SLUGS) assert.ok(roster.has(slug), slug);
});

test('a flat bonus goes on top of the total only', () => {
  const chaos = divineSheetOf('chaos');
  const shown = divineSkillNumbers(chaos, 'Enganação', line(1));
  assert.equal(shown.total, 5);
  assert.equal(shown.level, 1);
  assert.equal(divineSkillNumbers(chaos, 'Atletismo', line()).total, 3);
});

test('the picked proficiency never stacks or beats the staff', () => {
  const pick = { deity: 'thaliak', skill: 'História' };
  const divine = divineSheetOf('thaliak', pick);
  const shown = divineSkillNumbers(divine, 'História', line());
  assert.deepEqual([shown.level, shown.total], [1, 5]);
  assert.equal(divineSkillNumbers(divine, 'História', line(1)).level, 1);
  assert.equal(
    divineSkillNumbers(divine, 'História', line(0, { staffOverride: true }))
      .level,
    0
  );
});

test('a pick made for another deity or skill does not count', () => {
  const pick = { deity: 'thaliak', skill: 'História' };
  assert.equal(divineSheetOf('althyk', pick).proficiency, undefined);
  assert.equal(
    divineSheetOf('thaliak', { ...pick, skill: 'Atuação' }).proficiency,
    undefined
  );
});

test('resistances already on the sheet are not repeated', () => {
  const hades = divineSheetOf('hades');
  assert.deepEqual(divineResistances(hades, ['veneno']), ['Doenças']);
  assert.deepEqual(divineResistances(undefined, []), []);
});

test('swim follows the walk speed unless the staff set it', () => {
  const llymlaen = divineSheetOf('llymlaen');
  assert.equal(divineSwim(llymlaen, { walk: 9 }), 9);
  assert.equal(divineSwim(llymlaen, { walk: 9, swim: 12 }), 12);
  const staff = divineSheetOf('llymlaen', undefined, true);
  assert.equal(divineSwim(staff, { walk: 9 }), undefined);
});

test('a deity without anything to apply gives nothing', () => {
  assert.deepEqual(divineGrantsOf('bahamut'), {});
  assert.deepEqual(divineGrantsOf('toString'), {});
});

console.log(`\n${passed} tests passed`);
