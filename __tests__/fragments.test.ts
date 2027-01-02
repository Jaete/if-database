import assert from 'node:assert/strict';
import type { IClassKit } from '../db/classes/classKit.d';
import { fragmentsView } from '../lib/classRules/fragments';
import { normalizeFragments } from '../services/sheetEdit';

const kit = {
  resources: [{ id: 'fragmentos-temporais' }],
} as unknown as IClassKit;

async function main() {
  assert.equal(
    fragmentsView({ resources: [] } as unknown as IClassKit, 5, {}),
    undefined
  );
  assert.deepEqual(fragmentsView(kit, 5, undefined), {
    current: 5,
    max: 5,
    ruleMax: 5,
    usesPerRound: 1,
  });
  // Spent points stay spent when the level rises, and never pass the maximum.
  assert.equal(fragmentsView(kit, 6, { current: 2 })?.current, 2);
  assert.equal(fragmentsView(kit, 3, { current: 5 })?.current, 3);
  assert.equal(fragmentsView(kit, 16, {})?.usesPerRound, 1);
  assert.equal(fragmentsView(kit, 17, {})?.usesPerRound, 2);
  assert.equal(fragmentsView(kit, 4, { max: 9 })?.current, 9);

  const data: Record<string, unknown> = {
    fragments: { current: '3', max: '' },
  };
  normalizeFragments(data);
  assert.deepEqual(data.fragments, { current: 3 });
  assert.throws(() => normalizeFragments({ fragments: { current: -1 } }));

  console.log('fragments: ok');
  process.exit(0);
}
main();
