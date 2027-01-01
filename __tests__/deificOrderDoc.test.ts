/**
 * Parser of the Deific Orders document.
 *
 * Run with: npx tsx __tests__/deificOrderDoc.test.ts
 *
 * The fixture holds the shared rules and two orders as written, followed by a
 * made-up private appendix.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { ORDER_SHARED_RULES } from '../lib/pantheon/orderRules';
import { parseOrdersDocument } from '../services/deificOrderDoc.service';

let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failed++;
    console.error(`  ✗ ${name}`);
    console.error(error instanceof Error ? error.message : error);
  }
}

const source = readFileSync(
  path.join(__dirname, 'fixtures/deities/orders.md'),
  'utf8'
);
const document = parseOrdersDocument(source);
const [bahamut, cosmos] = document.orders;

test("reads Bahamut's order literally", () => {
  const { order } = bahamut;
  assert.equal(order.name, 'Draconiana (Draconianos)');
  assert.equal(order.deitySlug, 'bahamut');
  assert.equal(order.affinity, 'sagrada');
  assert.match(order.presentation ?? '', /^Os Draconianos veneram/);
  assert.equal(order.levelOneAbility?.name, 'Presença de Bahamut');
  assert.match(order.levelOneAbility?.text ?? '', /encerra a anterior\.$/);
  assert.deepEqual(
    order.aspects.map((a) => [a.kind, a.name]),
    [['impeto', 'Aspecto do Ímpeto']]
  );
  assert.deepEqual(
    order.grantedSpells.map((s) => `${s.level} ${s.name}`),
    [
      '1 Bless Weapon',
      '2 Holy Ray',
      '3 Magic Weapon, Greater',
      '4 Holy Mantle',
      '5 Lightga',
      '6 Radiance',
    ]
  );
  assert.deepEqual(bahamut.warnings, []);
});

test('domains and weapons are reported, not stored in the order', () => {
  assert.equal(bahamut.domains.length, 6);
  assert.deepEqual(cosmos.weapons, ['Falchion', 'Lança', 'Arco Longo']);
  assert.equal('domains' in bahamut.order, false);
  assert.equal('weapons' in bahamut.order, false);
});

test('nothing from the private appendix is read', () => {
  assert.equal(document.orders.length, 2);
  assert.doesNotMatch(JSON.stringify(document), /privado|Nota interna/);
});

test('a document without the appendix marker is refused', () => {
  assert.throws(() => parseOrdersDocument(source.split('# Apêndice')[0]));
});

test('the shared rules shown on the page match the document', () => {
  assert.deepEqual(document.sharedRules, [...ORDER_SHARED_RULES]);
});

if (failed) process.exit(1);
