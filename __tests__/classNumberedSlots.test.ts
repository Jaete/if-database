/**
 * The tabular layout with two-letter archetype numbers ("MB-CB-03",
 * "MB-CB-T01") and "4.1. NAME — 01/11" headings, on the Mago Branco document:
 * `npx tsx __tests__/classNumberedSlots.test.ts`. Pure.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildClassDoc, type IClassOverlay } from '../lib/classDoc';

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

const dir = path.join(__dirname, '..', 'novas-classes');
const overlay = JSON.parse(
  fs.readFileSync(path.join(dir, 'mago-branco.overlay.json'), 'utf8')
) as IClassOverlay;
const result = buildClassDoc(
  fs.readFileSync(path.join(dir, overlay.document!), 'utf8'),
  overlay
);
const kit = result.kit!;

test('counts match the document, with no error', () => {
  assert.deepEqual(
    result.issues.filter((i) => i.level === 'error'),
    []
  );
  assert.equal(kit.powers.length, 149);
  assert.equal(kit.archetypes.length, 11);
});

test('numbered headings give names, art, quote and roles', () => {
  assert.equal(kit.name, 'Mago Branco');
  const [first] = kit.archetypes;
  assert.equal(first.name, 'Curandeiro de Batalha');
  assert.deepEqual(first.roles, ['Arco e cura em combate']);
  assert.ok(first.quote && first.image);
});

test('two-letter numbers reach their archetype', () => {
  const technique = kit.powers.find((p) => p.ref === 'MB-CB-T01')!;
  assert.equal(technique.origin, 'exclusive');
  assert.equal(technique.archetypeId, 'curandeiro-de-batalha');
});

test('staff remarks and "(R)" never reach the public texts', () => {
  const open = [
    ...kit.sharedRules,
    ...kit.info.map((i) => i.value),
    ...kit.powers.map((p) => p.description),
  ].join('\n');
  assert.doesNotMatch(
    open,
    /\(R\)|Campos:|Retreino e publicação|Nota administrativa|Database|272/
  );
});

console.log(`\n${passed} testes passaram.`);
