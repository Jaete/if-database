import assert from 'node:assert/strict';
import {
  computeRound,
  deriveAlerts,
  expectedPlayers,
  resolveAuthors,
} from '../lib/adventurePostRound';

const N = 1;
const [A, B, C] = [10, 20, 30];
const topicId = 290;

const alerts = (
  posts: { id: number; userId: number | null }[],
  expected: number[],
  extra: Partial<Parameters<typeof deriveAlerts>[0]> = {}
) => {
  const r = computeRound({ posts, narratorUserId: N });
  return deriveAlerts({
    status: 'active',
    roundPostId: r.roundPostId,
    postedUserIds: r.postedUserIds,
    expected,
    narratorUserId: N,
    topicId,
    ...extra,
  });
};

// real topic sequence
const seq = [
  { id: 1, userId: N },
  { id: 2, userId: A },
  { id: 3, userId: B },
  { id: 4, userId: C },
  { id: 5, userId: N },
];
assert.deepEqual(computeRound({ posts: seq, narratorUserId: N }), {
  roundPostId: 5,
  postedUserIds: [],
});
assert.deepEqual(alerts(seq, [A, B, C]), []);
const afterAll = [
  ...seq,
  { id: 6, userId: C },
  { id: 7, userId: A },
  { id: 8, userId: B },
];
assert.deepEqual(alerts(afterAll, [A, B, C]), [
  { kind: 'allPosted', forUserId: N, key: 't290-r5-all' },
]);
const two = [...seq, { id: 6, userId: A }, { id: 7, userId: C }];
assert.deepEqual(alerts(two, [A, B, C]), [
  { kind: 'lastPlayer', forUserId: B, key: 't290-r5-last-20' },
]);

// narrator twice in a row restarts the round
const twice = [...two, { id: 8, userId: N }];
assert.deepEqual(computeRound({ posts: twice, narratorUserId: N }), {
  roundPostId: 8,
  postedUserIds: [],
});

// duplicate owner / narrator's own sheet / no forum id / unapproved
assert.deepEqual(
  expectedPlayers({
    participants: [
      { ownerForumUserId: A },
      { ownerForumUserId: A },
      { ownerForumUserId: N },
      { ownerForumUserId: null },
      {},
      { ownerForumUserId: B, status: 'approved' },
      { ownerForumUserId: C, status: 'pending' },
    ],
    narratorUserId: N,
  }),
  [A, B]
);

// single-player group
assert.deepEqual(alerts([{ id: 1, userId: N }], [A]), [
  { kind: 'lastPlayer', forUserId: A, key: 't290-r1-last-10' },
]);

// player joins mid-round: alert changes by itself
const mid = [
  { id: 1, userId: N },
  { id: 2, userId: A },
];
assert.equal(alerts(mid, [A])[0].kind, 'allPosted');
assert.equal(alerts(mid, [A, B])[0].forUserId, B);
assert.deepEqual(alerts(mid, [A, B, C]), []);
// leaves
assert.equal(
  alerts(
    mid,
    [A, B, C].filter((x) => x !== B && x !== C)
  )[0].kind,
  'allPosted'
);

// outsider posts are ignored for missing
const outsider = [
  { id: 1, userId: N },
  { id: 2, userId: 99 },
  { id: 3, userId: A },
];
assert.deepEqual(
  alerts(outsider, [A, B]).map((a) => a.forUserId),
  [B]
);
assert.equal(
  alerts(
    [
      { id: 1, userId: N },
      { id: 2, userId: 99 },
    ],
    [A]
  )[0].forUserId,
  A
);

// unrecognised authors (null) are ignored
assert.deepEqual(
  computeRound({
    posts: [
      { id: 1, userId: N },
      { id: 2, userId: null },
    ],
    narratorUserId: N,
  }).postedUserIds,
  []
);

// no narrator post -> no round, no alert
const noRound = [{ id: 2, userId: A }];
assert.deepEqual(computeRound({ posts: noRound, narratorUserId: N }), {
  roundPostId: null,
  postedUserIds: [],
});
assert.deepEqual(alerts(noRound, [A]), []);

// status / problem / empty expected
assert.deepEqual(alerts(seq, [A], { status: 'finished' }), []);
assert.deepEqual(alerts(seq, [A], { problem: 'login' }), []);
assert.deepEqual(alerts(seq, []), []);

// idempotent key
assert.deepEqual(alerts(two, [A, B, C]), alerts(two, [A, B, C]));

// resolveAuthors
const dir = [
  { name: 'Ademiro', forumUserId: 10 },
  { name: 'Dup', forumUserId: 1 },
  { name: 'dup ', forumUserId: 2 },
  { name: 'Dup', forumUserId: 1 },
  { name: 'Nara  Lee', forumUserId: 3 },
];
const res = resolveAuthors(
  [
    { id: 1, author: ' ademiro' },
    { id: 2, author: 'DUP' },
    { id: 3, author: 'nara lee' },
    { id: 4, author: 'Ghost' },
    { id: 5, author: 'Ghost' },
    { id: 6, author: 'Ademiro'.normalize('NFD') },
  ],
  dir
);
assert.deepEqual(res.resolved, [
  { id: 1, userId: 10 },
  { id: 3, userId: 3 },
  { id: 6, userId: 10 },
]);
assert.deepEqual(res.unknown, ['DUP', 'Ghost']);

console.log('adventurePostRound: ok');
