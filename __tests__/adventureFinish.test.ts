import assert from 'node:assert/strict';
import { parseOverrides, validXp } from '../lib/adventure';
import {
  GROUP_XP_MAX,
  buildFinishBody,
  finishReason,
  parseXpInput,
  receiptRange,
  receiptValue,
  rangeText,
  targetValue,
  type IReceiptLine,
  type IReceiptTarget,
} from '../lib/adventureFinish';
import { XP_GRANT_MAX } from '../services/levelUp.service';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const id = (n: number) => String(n).padStart(24, 'a');
const party: IReceiptTarget[] = [
  { id: id(1), name: 'Kael', level: 5, xp: 0 },
  { id: id(2), name: 'Sera', level: 5, xp: 100 },
  { id: id(3), name: 'Tib', level: 7, xp: 0 },
];
const mission: IReceiptLine = { line: 'Missão rank B', value: 1000 };
const creatures: IReceiptLine = {
  line: '2 criaturas nv 7',
  value: 0,
  creature: { lvl: 7, qty: 2 },
};

test('the client cap equals the server cap', () => {
  assert.equal(GROUP_XP_MAX, XP_GRANT_MAX);
});

test('receipt values: creatures depend on each character level', () => {
  assert.equal(receiptValue([mission], 5), 1000);
  assert.equal(receiptValue([creatures], 5), 600); // (200 + 50*2) * 2
  assert.equal(receiptValue([creatures], 7), 400);
  assert.equal(receiptValue([mission, creatures], 7), 1400);
  assert.deepEqual(receiptRange([creatures], party), { min: 400, max: 600 });
  assert.equal(rangeText(400, 600), '+400–600');
  assert.equal(rangeText(1000, 1000), '+1.000');
});

test('typed values: whole numbers, no sign, within the cap', () => {
  assert.deepEqual(parseXpInput('250'), { n: 250 });
  assert.deepEqual(parseXpInput(' 1.500 '), { n: 1500 });
  assert.deepEqual(parseXpInput('0'), { n: 0 });
  for (const bad of ['', '  ', '-200', '+5', '1,5', '12a', '1.5e3']) {
    assert.ok('err' in parseXpInput(bad), bad);
  }
  assert.deepEqual(parseXpInput('1000000'), { n: 1_000_000 });
  assert.ok('err' in parseXpInput('1000001'));
  assert.ok('err' in targetValue([{ line: 'x', value: 2_000_000 }], party[0]));
  assert.deepEqual(targetValue([mission], party[0], '0'), { n: 0 });
});

test('body: one xpAll when everyone gets the same', () => {
  assert.deepEqual(buildFinishBody([mission], party, {}), { xpAll: 1000 });
  assert.deepEqual(buildFinishBody([], party, {}), { xpAll: 0 });
});

test('body: creatures against other levels go in overrides', () => {
  const body = buildFinishBody([creatures], party, {});
  assert.deepEqual(body, { xpAll: 600, overrides: { [id(3)]: 400 } });
});

test('body: typed adjustments override, zero included', () => {
  const body = buildFinishBody([mission], party, {
    [id(2)]: '0',
    [id(3)]: '750',
  });
  assert.deepEqual(body, {
    xpAll: 1000,
    overrides: { [id(2)]: 0, [id(3)]: 750 },
  });
});

test('body: null when any value is invalid', () => {
  assert.equal(buildFinishBody([mission], party, { [id(1)]: '-5' }), null);
  assert.equal(buildFinishBody([mission], party, { [id(1)]: '' }), null);
});

test('body is accepted by the server-side validators', () => {
  const body = buildFinishBody([creatures, mission], party, {
    [id(2)]: '0',
  });
  assert.ok(body && validXp(body.xpAll));
  const parsed = parseOverrides(body?.overrides);
  assert.ok(parsed);
  for (const v of Object.values(parsed!)) assert.ok(validXp(v));
});

test('reason mirrors the server text', () => {
  assert.equal(finishReason(10, 'A Torre'), 'Aventura: A Torre');
  assert.equal(finishReason(10, null), 'Aventura: tópico #10');
});

console.log(`${passed} passed`);
