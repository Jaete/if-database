import assert from 'node:assert/strict';
import {
  finishBodyFor,
  parseGilText,
  planFinish,
} from '../lib/adventureFinishPlan';
import type { IPlanArgs } from '../lib/adventureFinishPlan';
import { parseBonus, parseGilOverrides } from '../lib/adventureLedger';
import type { ILedgerEntryLike } from '../lib/adventureLedger';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const id = (n: number) => String(n).padStart(24, 'a');
const targets = [
  { id: id(1), name: 'Kael Veridian', level: 5, xp: 0 },
  { id: id(2), name: 'Lyra Thessaly', level: 6, xp: 0 },
];
const ledger: ILedgerEntryLike[] = [
  {
    _id: id(50),
    rev: 2,
    status: 'open',
    kind: 'xp',
    reason: 'Conselho',
    recipients: [{ playerId: id(2), xp: 150 }],
  },
  {
    _id: id(51),
    rev: 1,
    status: 'open',
    kind: 'item',
    recipients: [
      {
        playerId: id(1),
        gil: 250,
        items: [{ itemId: id(7), name: 'Poção', qty: 2 }],
      },
    ],
  },
  {
    _id: id(52),
    rev: 1,
    status: 'settled',
    kind: 'xp',
    recipients: [{ playerId: id(1), xp: 999 }],
  },
];
const base: IPlanArgs = {
  targets,
  lines: [{ line: 'Missão rank C', value: 750 }],
  ledger,
  bonus: {},
  gilAll: '500',
  gilAdjust: {},
};

test('gil text: empty is none, whole numbers up to the cap', () => {
  assert.deepEqual(parseGilText(''), { n: 0 });
  assert.deepEqual(parseGilText('1.500'), { n: 1500 });
  assert.ok('err' in parseGilText('-1'));
  assert.ok('err' in parseGilText('1000001'));
});

test('plan: closing + open ledger + bonus, gil and items per person', () => {
  const plan = planFinish({
    ...base,
    bonus: { [id(2)]: { xp: '300', reason: ' Segurou o teto ' } },
    gilAdjust: { [id(1)]: '300' },
  });
  assert.equal(plan.invalid, false);
  const [kael, lyra] = plan.people;
  assert.equal(kael.xpTotal, 750); // the settled entry never counts
  assert.equal(lyra.xpTotal, 750 + 150 + 300);
  assert.equal(lyra.bonus.xp, 300);
  assert.equal(kael.missionGil, 300);
  assert.equal(kael.gilAdjusted, true);
  assert.equal(kael.gilTotal, 550);
  assert.equal(lyra.gilTotal, 500);
  assert.deepEqual(kael.items, [{ name: 'Poção', qty: 2 }]);
  assert.deepEqual(plan.range, { min: 750, max: 1200 });
  assert.equal(plan.totals.items, 2);
  assert.equal(plan.totals.ledgerXp, 150);
  assert.equal(plan.hasRewards, true);
});

test('plan: a bonus needs both values; an empty open row is ignored', () => {
  const noReason = planFinish({
    ...base,
    bonus: { [id(1)]: { xp: '200', reason: '' } },
  });
  assert.equal(noReason.invalid, true);
  assert.match(noReason.people[0].bonus.reasonError ?? '', /Kael/);
  const noXp = planFinish({
    ...base,
    bonus: { [id(1)]: { xp: '', reason: 'x' } },
  });
  assert.equal(noXp.invalid, true);
  const empty = planFinish({
    ...base,
    bonus: { [id(1)]: { xp: '', reason: '' } },
  });
  assert.equal(empty.invalid, false);
  assert.equal(
    finishBodyFor({ ...base, bonus: { [id(1)]: { xp: '', reason: '' } } })
      ?.bonus,
    undefined
  );
});

test('plan: gil over the cap per person blocks, with the ledger gil counted', () => {
  const plan = planFinish({ ...base, gilAll: '999900' });
  assert.equal(plan.invalid, true);
  assert.ok(plan.people[0].gilError, 'Kael: 999.900 + 250');
  assert.equal(plan.people[1].gilError, undefined);
  assert.equal(finishBodyFor({ ...base, gilAll: '999900' }), null);
  assert.equal(
    planFinish({ ...base, gilAll: 'abc' }).gilAllError !== undefined,
    true
  );
});

test('body: sources, bonus, gil override and the seal of the open entries', () => {
  const body = finishBodyFor({
    ...base,
    bonus: { [id(2)]: { xp: '300', reason: 'Segurou o teto' } },
    gilAdjust: { [id(1)]: '300', [id(2)]: '500' },
  })!;
  assert.equal(body.xpAll, 750);
  assert.deepEqual(body.xpSources, [{ label: 'Missão rank C', value: 750 }]);
  assert.equal(body.gilAll, 500);
  assert.deepEqual(body.gilOverrides, { [id(1)]: 300 }); // equal to the group: dropped
  assert.ok(parseBonus(body.bonus).ok);
  assert.ok(parseGilOverrides(body.gilOverrides).ok);
  assert.equal(body.ledgerSeal, `${id(50)}:2,${id(51)}:1`);
});

test('plan: nothing to deliver is flagged', () => {
  const plan = planFinish({ ...base, lines: [], ledger: [], gilAll: '' });
  assert.equal(plan.hasRewards, false);
  assert.deepEqual(
    finishBodyFor({ ...base, lines: [], ledger: [], gilAll: '' }),
    {
      xpAll: 0,
      ledgerSeal: '',
    }
  );
});

console.log(`${passed} passed`);
