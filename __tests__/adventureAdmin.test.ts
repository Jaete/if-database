import assert from 'node:assert/strict';
import {
  adventureAttentionRank,
  buildAdventureListQuery,
  compareByAttention,
  deleteBlocker,
  parseTopicRef,
  sanitizeAdventureTitle,
  STALE_PENDING_MS,
} from '../lib/adventure';
import {
  reopenBlockedReason,
  xpAmountLabel,
  xpPlayerNotice,
  xpStateLabel,
} from '../lib/adventureFormat';
import { canManageAdventures } from '../lib/roles';

let passed = 0;
const test = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
};

const BASE = 'https://forum.example.com';

test('canManageAdventures: admin only', () => {
  assert.equal(canManageAdventures('admin'), true);
  for (const r of ['editor', 'narrator', 'viewer', undefined, null, 'root'])
    assert.equal(canManageAdventures(r), false, String(r));
});

test('parseTopicRef accepts', () => {
  assert.equal(parseTopicRef(290, BASE), 290);
  assert.equal(parseTopicRef('290', BASE), 290);
  assert.equal(parseTopicRef(`${BASE}/t290-slug`, BASE), 290);
  assert.equal(parseTopicRef(`${BASE}/t290p20-slug#123`, BASE), 290);
  assert.equal(parseTopicRef(`${BASE}/t290-slug?x=1`, BASE), 290);
});

test('parseTopicRef refuses', () => {
  for (const bad of [
    'https://evil.com/t290-slug',
    `${BASE}/f12-forum`,
    0,
    '0',
    1234567890,
    `${BASE}/t1234567890-x`,
    'abc',
    null,
    undefined,
    {},
    [],
  ])
    assert.equal(parseTopicRef(bad, BASE), null, String(bad));
});

test('sanitizeAdventureTitle', () => {
  assert.equal(sanitizeAdventureTitle('a\u0000b\u0007c'), 'a b c');
  assert.equal(
    sanitizeAdventureTitle('  muito    espaço \n aqui '),
    'muito espaço aqui'
  );
  assert.equal(sanitizeAdventureTitle('x'.repeat(300))?.length, 200);
  assert.equal(sanitizeAdventureTitle('   '), null);
  assert.equal(sanitizeAdventureTitle(''), null);
  assert.equal(sanitizeAdventureTitle(5), null);
  assert.equal(sanitizeAdventureTitle(null), null);
  assert.equal(sanitizeAdventureTitle('[Aventura] A Torre'), 'A Torre');
});

const PAYOUT_FAILED = {
  $or: [
    { 'participants.xpStatus': 'failed' },
    { 'participants.lootStatus': 'failed' },
  ],
};
const PAYOUT_PENDING = {
  $or: [
    { 'participants.xpStatus': 'pending' },
    { 'participants.lootStatus': 'pending' },
  ],
};
const PAYOUT_ANY = {
  $or: [
    { 'participants.xpStatus': { $in: ['failed', 'pending'] } },
    { 'participants.lootStatus': { $in: ['failed', 'pending'] } },
  ],
};

test('deleteBlocker', () => {
  const old = new Date(Date.now() - STALE_PENDING_MS - 60_000);
  const fresh = new Date();
  assert.equal(deleteBlocker({ participants: [] }), null);
  assert.equal(
    deleteBlocker({
      participants: [{ xpStatus: 'granted' }, { xpStatus: undefined }],
    }),
    null
  );
  assert.equal(deleteBlocker({ participants: [{ xpStatus: 'failed' }] }), null);
  assert.match(
    deleteBlocker({
      participants: [{ xpStatus: 'pending', xpPendingSince: fresh }],
    }) ?? '',
    /em andamento/
  );
  assert.match(
    deleteBlocker({
      participants: [{ xpStatus: 'pending', xpPendingSince: old }],
    }) ?? '',
    /Reenviar entregas/
  );
  assert.match(
    deleteBlocker({
      participants: [
        { xpStatus: 'pending', xpPendingSince: old },
        { xpStatus: 'pending', xpPendingSince: fresh },
      ],
    }) ?? '',
    /em andamento/
  );
});

test('deleteBlocker and attention rank also read the loot status', () => {
  const old = new Date(Date.now() - STALE_PENDING_MS - 60_000);
  assert.equal(
    deleteBlocker({
      participants: [{ xpStatus: 'granted', lootStatus: 'failed' }],
    }),
    null
  );
  assert.match(
    deleteBlocker({
      participants: [
        {
          xpStatus: 'granted',
          lootStatus: 'pending',
          lootPendingSince: new Date(),
        },
      ],
    }) ?? '',
    /em andamento/
  );
  assert.match(
    deleteBlocker({
      participants: [
        { xpStatus: 'granted', lootStatus: 'pending', lootPendingSince: old },
      ],
    }) ?? '',
    /Reenviar entregas/
  );
  const adv = (status: string, loot: string) => ({
    status,
    participants: [{ xpStatus: 'granted', lootStatus: loot }],
  });
  assert.equal(adventureAttentionRank(adv('finished', 'failed')), 0);
  assert.equal(adventureAttentionRank(adv('finished', 'pending')), 1);
  assert.equal(adventureAttentionRank(adv('finished', 'granted')), 3);
  assert.deepEqual(buildAdventureListQuery({ xp: 'failed' }).filter, {
    $and: [PAYOUT_FAILED],
  });
});

test('buildAdventureListQuery defaults', () => {
  const q = buildAdventureListQuery({});
  assert.deepEqual(q.filter, {});
  assert.deepEqual(q.sort, { createdAt: -1, _id: -1 });
  assert.equal(q.skip, 0);
  assert.equal(q.limit, 50);
});

test('buildAdventureListQuery limit, page, sort', () => {
  assert.equal(buildAdventureListQuery({ limit: 5000 }).limit, 100);
  assert.equal(buildAdventureListQuery({ limit: '20' }).limit, 20);
  assert.equal(buildAdventureListQuery({ limit: -3 }).limit, 50);
  assert.equal(buildAdventureListQuery({ limit: 'x' }).limit, 50);
  assert.equal(buildAdventureListQuery({ page: 3, limit: 10 }).skip, 20);
  for (const page of [0, -1, 'abc', 1.5, null, {}])
    assert.equal(buildAdventureListQuery({ page }).skip, 0, String(page));
  assert.deepEqual(buildAdventureListQuery({ sort: 'title' }).sort, {
    topicTitle: 1,
    _id: 1,
  });
  assert.deepEqual(buildAdventureListQuery({ sort: '-finished' }).sort, {
    finishedAt: -1,
    _id: -1,
  });
  for (const sort of ['bogus', '-', '__proto__', 'constructor', 5, {}])
    assert.deepEqual(
      buildAdventureListQuery({ sort }).sort,
      { createdAt: -1, _id: -1 },
      String(sort)
    );
});

test('buildAdventureListQuery status, narrator, xp', () => {
  const f = (input: object) => buildAdventureListQuery(input).filter;
  assert.deepEqual(f({ status: 'active' }), { $and: [{ status: 'active' }] });
  assert.deepEqual(f({ status: 'finished' }), {
    $and: [{ status: 'finished' }],
  });
  assert.deepEqual(f({ status: 'all' }), {});
  assert.deepEqual(f({ status: 'weird' }), {});
  assert.deepEqual(f({ narrator: 77 }), {
    $and: [{ narratorForumUserId: 77 }],
  });
  assert.deepEqual(f({ narrator: { $gt: 0 } }), {});
  assert.deepEqual(f({ xp: 'failed' }), {
    $and: [PAYOUT_FAILED],
  });
  assert.deepEqual(f({ xp: 'pending' }), {
    $and: [PAYOUT_PENDING],
  });
  assert.deepEqual(f({ xp: 'none' }), {
    $and: [{ participants: { $size: 0 } }],
  });
  assert.deepEqual(f({ status: 'active', xp: 'failed' }), {
    $and: [{ status: 'active' }, PAYOUT_FAILED],
  });
});

test('buildAdventureListQuery q', () => {
  const f = (input: object) => buildAdventureListQuery(input).filter;
  assert.deepEqual(f({ q: '290' }), { $and: [{ forumTopicId: 290 }] });
  const text = f({ q: 'torre' }).$and as { $or: { [k: string]: RegExp }[] }[];
  assert.equal(text[0].$or.length, 2);
  assert.ok(text[0].$or[0].topicTitle.test('A TORRE negra'));
  assert.ok(text[0].$or[1].narratorUsername.test('Torremolinos'));
  const withPlayers = f({ q: 'ana', playerIds: ['a'.repeat(24), 5, 'b'] })
    .$and as { $or: unknown[] }[];
  assert.equal(withPlayers[0].$or.length, 3);
  assert.deepEqual(withPlayers[0].$or[2], {
    'participants.playerId': { $in: ['a'.repeat(24), 'b'] },
  });
  const noIds = f({ q: 'ana', playerIds: [] }).$and as { $or: unknown[] }[];
  assert.equal(noIds[0].$or.length, 2);
});

test('buildAdventureListQuery escapes regex', () => {
  const f = buildAdventureListQuery({ q: '.*(' }).filter.$and as {
    $or: { topicTitle: RegExp }[];
  }[];
  const re = f[0].$or[0].topicTitle;
  assert.ok(re.test('a .*( b'));
  assert.ok(!re.test('abc'));
  const both = buildAdventureListQuery({ q: 'x', status: 'active' }).filter
    .$and as unknown[];
  assert.equal(both.length, 2);
  assert.deepEqual(both[0], { status: 'active' });
});

test('buildAdventureListQuery never throws on junk', () => {
  for (const junk of [null, undefined, 5, 'x', [], { q: {}, status: {} }])
    buildAdventureListQuery(junk as never);
});

test('buildAdventureListQuery xp filter, including any', () => {
  const f = (input: object) => buildAdventureListQuery(input).filter;
  assert.deepEqual(f({ xp: 'any' }), {
    $and: [PAYOUT_ANY],
  });
  assert.deepEqual(f({ xp: 'pending' }), {
    $and: [PAYOUT_PENDING],
  });
  for (const xp of ['granted', '$ne', '', 5, {}, ['failed']])
    assert.deepEqual(f({ xp }), {}, String(xp));
  // Combined with the situation filter.
  assert.deepEqual(f({ status: 'finished', xp: 'failed' }), {
    $and: [{ status: 'finished' }, PAYOUT_FAILED],
  });
});

test('attention sort: whitelist, flag and tie-break', () => {
  const q = buildAdventureListQuery({ sort: 'attention' });
  assert.equal(q.attention, true);
  assert.deepEqual(q.sort, { createdAt: -1, _id: -1 });
  // Only the exact key: a descending prefix is not a valid variant.
  for (const sort of ['-attention', 'Attention', 'attention ', 'created'])
    assert.equal(buildAdventureListQuery({ sort }).attention, undefined, sort);
  // Absent sort keeps the old default.
  assert.equal(buildAdventureListQuery({}).attention, undefined);
});

test('attention rank: failed, pending, active, then the rest', () => {
  const adv = (status: string, ...xp: string[]) => ({
    status,
    participants: xp.map((xpStatus) => ({ xpStatus })),
    createdAt: new Date('2026-01-01'),
  });
  assert.equal(adventureAttentionRank(adv('finished', 'granted', 'failed')), 0);
  assert.equal(adventureAttentionRank(adv('finished', 'pending', 'failed')), 0);
  assert.equal(
    adventureAttentionRank(adv('finished', 'granted', 'pending')),
    1
  );
  assert.equal(adventureAttentionRank(adv('active')), 2);
  assert.equal(adventureAttentionRank(adv('finished', 'granted')), 3);
  const old = { ...adv('active'), createdAt: new Date('2026-01-01') };
  const recent = { ...adv('active'), createdAt: new Date('2026-06-01') };
  const failed = {
    ...adv('finished', 'failed'),
    createdAt: new Date('2025-01-01'),
  };
  const done = {
    ...adv('finished', 'granted'),
    createdAt: new Date('2026-12-01'),
  };
  const sorted = [done, old, recent, failed].sort(compareByAttention);
  assert.deepEqual(sorted, [failed, recent, old, done]);
});

test('attention sort: equal ranks and dates fall back to _id, so pages are stable', () => {
  const at = new Date('2026-03-01');
  const row = (_id: string) => ({
    _id,
    status: 'active',
    participants: [],
    createdAt: at,
  });
  const rows = [row('aaa2'), row('aaa3'), row('aaa1')];
  const forward = [...rows].sort(compareByAttention).map((r) => r._id);
  const backward = [...rows]
    .reverse()
    .sort(compareByAttention)
    .map((r) => r._id);
  assert.deepEqual(forward, ['aaa3', 'aaa2', 'aaa1']);
  assert.deepEqual(backward, forward, 'input order does not matter');
});

test('xp glossary: one vocabulary for the three states', () => {
  assert.equal(xpStateLabel('granted'), 'XP entregue');
  assert.equal(xpStateLabel('pending'), 'XP a caminho');
  assert.equal(xpStateLabel('failed'), 'XP não entregue');
  assert.equal(xpAmountLabel(450, 'granted'), '+450 XP entregue');
  assert.equal(xpAmountLabel(450, 'pending'), '+450 XP a caminho');
  assert.equal(xpAmountLabel(450, 'failed'), '+450 XP não entregue');
  assert.equal(xpAmountLabel(0, 'granted'), 'sem XP');
  assert.equal(
    xpPlayerNotice('pending', '2026-03-02T15:00:00.000Z'),
    'Entrega a caminho desde 02/03 — a staff já foi avisada'
  );
  assert.equal(
    xpPlayerNotice('failed'),
    'Entrega não concluída — a staff já foi avisada'
  );
  assert.ok(reopenBlockedReason(true).includes('reenvie antes de reabrir'));
  assert.ok(reopenBlockedReason(false).includes('Aguarde'));
});

console.log(`\n${passed} passed`);
