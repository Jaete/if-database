import assert from 'node:assert/strict';
import {
  buildReport,
  deliveryOf,
  type IRoundLike,
} from '../lib/adventureReport';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const round = (over: Partial<IRoundLike['participants'][number]>[]) =>
  ({
    round: 1,
    sources: [
      {
        line: 'Missão',
        unit: 'xp',
        value: 100,
        scope: 'group',
        kind: 'source',
        recipients: 'all',
      },
      {
        line: 'Ideia',
        unit: 'xp',
        value: 10,
        scope: 'individual',
        kind: 'entry',
        recipients: ['b'],
        forumPostId: 9,
      },
    ],
    participants: over.map((o, i) => ({
      playerId: String.fromCharCode(97 + i),
      name: `P${i}`,
      level: 3,
      xp: 100,
      gil: 0,
      xpStatus: 'granted' as const,
      ...o,
    })),
  }) as IRoundLike;

test('delivery: none, done, pending, partial', () => {
  assert.equal(deliveryOf(null), 'none');
  assert.equal(deliveryOf(round([])), 'none');
  assert.equal(deliveryOf(round([{}, { lootStatus: 'granted' }])), 'done');
  assert.equal(deliveryOf(round([{}, { xpStatus: 'pending' }])), 'pending');
  assert.equal(deliveryOf(round([{ lootStatus: 'pending' }])), 'pending');
  assert.equal(deliveryOf(round([{ lootStatus: 'failed' }])), 'partial');
  assert.equal(
    deliveryOf(round([{ xpStatus: 'pending' }, { xpStatus: 'failed' }])),
    'partial'
  );
});

test('buildReport: estados sem mensagem, nomes nos destinatários, subiu de nível', () => {
  const r = round([
    { levelUnlocked: 4, image: 'i.png', ownerUsername: 'dono' },
    { xpStatus: 'failed', lootStatus: 'pending', levelUnlocked: 3 },
  ]);
  // A stored error must never reach the report, even on a loose object.
  (r.participants[1] as unknown as { xpError: string }).xpError = 'segredo';
  const rep = buildReport(r);
  assert.equal(rep.participants[0].levelUnlocked, 4);
  assert.equal(rep.participants[1].levelUnlocked, null, 'not above the sealed');
  assert.equal(rep.participants[0].image, 'i.png');
  assert.equal(rep.participants[1].image, null);
  assert.equal(rep.participants[1].xpState, 'failed');
  assert.equal(rep.participants[1].lootState, 'pending');
  assert.equal(rep.participants[0].lootState, 'ok');
  assert.deepEqual(rep.sources[0].recipients, 'all');
  assert.deepEqual(rep.sources[1].recipients, ['P1']);
  assert.equal(rep.sources[1].postId, 9);
  assert.equal(rep.sources[0].postId, null);
  assert.deepEqual(rep.totals, { xp: 200, gil: 0, items: 0 });
  assert.ok(!JSON.stringify(rep).includes('segredo'));
});

console.log(`\n${passed} testes passaram`);
