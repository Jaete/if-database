import assert from 'node:assert/strict';
import {
  cleanActorName,
  computePosters,
  computeRound,
  deriveAlerts,
  expectedPlayers,
  mergeStamps,
  parsePostDate,
  resolveAuthors,
  type IPostStamp,
} from '../lib/adventurePostRound';

const N = 1;
const [A, B, C] = [10, 20, 30];
const topicId = 290;

const alertsAll = (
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

// the narrator alert has its own block below; the rest ignores it
const alerts = (...args: Parameters<typeof alertsAll>) =>
  alertsAll(...args).filter((a) => a.kind !== 'narratorPosted');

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

// ── playerPosted ──
const pa = (userId: number, name: string, postId: number) => ({
  userId,
  name,
  postId,
});
const posted = (
  posters: ReturnType<typeof pa>[],
  extra: Partial<Parameters<typeof deriveAlerts>[0]> = {}
) =>
  deriveAlerts({
    status: 'active',
    roundPostId: 5,
    postedUserIds: posters.map((p) => p.userId),
    expected: [A, B, C],
    narratorUserId: N,
    topicId,
    posters,
    ...extra,
  }).filter((a) => a.kind === 'playerPosted');

// others and the narrator hear it; the author does not
const one = posted([pa(A, 'Maelis', 6)]);
assert.deepEqual(
  one.map((a) => a.forUserId).sort((x, y) => x - y),
  [N, B, C]
);
assert.ok(one.every((a) => a.actorName === 'Maelis' && a.postId === 6));
assert.ok(one.every((a) => a.key === 't290-r5-p6'));
assert.ok(!one.some((a) => a.forUserId === A));

// one per author: only the latest post counts, a new post is a new key
const dup = posted([pa(A, 'Maelis', 9), pa(A, 'Maelis', 6), pa(B, 'Bo', 7)]);
assert.deepEqual(
  dup.filter((a) => a.forUserId === C).map((a) => a.key),
  ['t290-r5-p9', 't290-r5-p7']
);
// coexists with lastPlayer (B is the only one missing, and also hears A)
const both = alerts(
  [...seq, { id: 6, userId: A }, { id: 7, userId: C }],
  [A, B, C],
  { posters: [pa(C, 'Cy', 7), pa(A, 'Ana', 6)] }
);
assert.deepEqual(
  both.filter((a) => a.forUserId === B).map((a) => a.kind),
  ['lastPlayer', 'playerPosted', 'playerPosted']
);
// not a player (e.g. a stale id), no round, problem, nobody expected: none
assert.deepEqual(posted([pa(99, 'Fulano', 6)]), []);
assert.deepEqual(posted([pa(A, 'Ana', 6)], { roundPostId: null }), []);
assert.deepEqual(posted([pa(A, 'Ana', 6)], { problem: 'gone' }), []);
assert.deepEqual(posted([pa(A, 'Ana', 6)], { expected: [] }), []);
assert.deepEqual(posted([pa(A, 'Ana', 4)]), [], 'older than the round');
// narrator never counts as a poster; no posters: no alerts
assert.deepEqual(posted([pa(N, 'Narr', 6)]), []);
assert.deepEqual(posted([]), []);
// missing name is carried as empty (the script falls back)
assert.equal(posted([pa(A, '', 6)])[0].actorName, '');

// ── narratorPosted ──
const nar = (extra: Partial<Parameters<typeof deriveAlerts>[0]> = {}) =>
  deriveAlerts({
    status: 'active',
    roundPostId: 5,
    postedUserIds: [],
    expected: [A, B, C],
    narratorUserId: N,
    topicId,
    narratorName: 'Mestre',
    ...extra,
  }).filter((a) => a.kind === 'narratorPosted');

// every player hears it, the narrator does not; keyed by the round post
const np = nar();
assert.deepEqual(
  np.map((a) => a.forUserId),
  [A, B, C]
);
assert.ok(
  np.every(
    (a) =>
      a.key === 't290-r5-narrator' && a.actorName === 'Mestre' && a.postId === 5
  )
);
// a new narrator post is a new key; players who posted still hear it
assert.equal(nar({ roundPostId: 9 })[0].key, 't290-r9-narrator');
assert.equal(nar({ postedUserIds: [A, B, C] }).length, 3);
// coexists with lastPlayer, no suppression
assert.deepEqual(
  alertsAll(two, [A, B, C]).map((a) => a.kind),
  ['narratorPosted', 'narratorPosted', 'narratorPosted', 'lastPlayer']
);
// narrator listed as expected is still skipped
assert.deepEqual(
  nar({ expected: [N, A] }).map((a) => a.forUserId),
  [A]
);
// no round, problem, inactive, nobody expected: none
assert.deepEqual(nar({ roundPostId: null }), []);
assert.deepEqual(nar({ problem: 'login' }), []);
assert.deepEqual(nar({ status: 'finished' }), []);
assert.deepEqual(nar({ expected: [] }), []);
// missing or malicious name: empty / cleaned text
assert.equal(nar({ narratorName: undefined })[0].actorName, '');
assert.equal(nar({ narratorName: '' })[0].actorName, '');
assert.equal(
  nar({ narratorName: '<img src=x onerror=alert(1)>\u0007' })[0].actorName,
  'img src=x onerror=alert(1)'
);

// computePosters
const cp = (
  posts: { id: number; userId: number | null; author: string }[],
  roundPostId: number | null,
  previous?: ReturnType<typeof pa>[]
) => computePosters({ posts, narratorUserId: N, roundPostId, previous });
assert.deepEqual(
  cp(
    [
      { id: 4, userId: A, author: 'Old' },
      { id: 6, userId: A, author: 'Ana' },
      { id: 7, userId: B, author: 'Bo' },
      { id: 8, userId: N, author: 'Narr' },
      { id: 9, userId: null, author: 'Ghost' },
    ],
    5
  ),
  [pa(B, 'Bo', 7), pa(A, 'Ana', 6)]
);
assert.deepEqual(cp([{ id: 6, userId: A, author: 'Ana' }], null), []);
assert.deepEqual(
  cp([{ id: 12, userId: A, author: 'Ana' }], 5, [
    pa(A, 'Ana', 6),
    pa(B, 'Bo', 7),
  ]),
  [pa(A, 'Ana', 12), pa(B, 'Bo', 7)]
);
assert.deepEqual(
  cp([], 8, [pa(A, 'Ana', 6)]),
  [],
  'carried posts predate round'
);
assert.equal(
  cp(
    Array.from({ length: 30 }, (_, i) => ({
      id: 10 + i,
      userId: 100 + i,
      author: `p${i}`,
    })),
    5
  ).length,
  20
);
assert.equal(
  cleanActorName('  Ana\n\u0007<img onerror=x>  Lee '),
  'Ana img onerror=x Lee'
);
assert.equal(cleanActorName('x'.repeat(100)).length, 60);
assert.equal(cleanActorName(undefined), '');

// post dates: relative, absolute and unknown
assert.deepEqual(parsePostDate('Hoje às 10:35'), { time: '10:35' });
assert.deepEqual(parsePostDate('Ontem às 9:05'), { time: '09:05' });
assert.deepEqual(parsePostDate('24/12/2026, 18:45'), {
  time: '18:45',
  date: '24/12/2026',
});
assert.equal(parsePostDate('Há 5 minutos'), null);
assert.equal(parsePostDate(undefined), null);

// only another time or day under the same id is a repost
{
  const read = (date: string, previous: IPostStamp[] = []) =>
    mergeStamps(previous, [{ id: 3578, date }]);
  // Data stored before stamps existed: nothing is a repost.
  const first = read('Hoje às 10:35');
  assert.equal(first[0].rev, undefined);
  for (const same of ['Ontem às 10:35', '27/12/2026, 10:35']) {
    assert.equal(read(same, first)[0].rev, undefined, same);
  }
  const absolute = read('27/12/2026, 10:35', first);
  assert.equal(read('28/12/2026, 10:35', absolute)[0].rev, 1);
  const repost = read('Hoje às 11:02', first);
  assert.equal(repost[0].rev, 1);
  // A stale copy of the page, then the fresh one again.
  const stale = read('Hoje às 10:35', repost);
  assert.deepEqual(stale, repost);
  assert.equal(read('Hoje às 11:02', stale)[0].rev, 1);
  assert.equal(read('Hoje às 12:00', stale)[0].rev, 2);
  // Deleted and not read yet: the stamp stays for when the id comes back.
  assert.deepEqual(
    mergeStamps(first, [{ id: 3576, date: 'Hoje às 08:00' }])[0],
    first[0]
  );
}

// a reposted post gets its own alert keys
{
  const keys = (stamps: IPostStamp[]) => [
    ...new Set(
      deriveAlerts({
        status: 'active',
        roundPostId: 100,
        postedUserIds: [10],
        expected: [10, 20],
        narratorUserId: N,
        topicId: 7,
        posters: [{ userId: 10, name: 'Ana', postId: 110 }],
        stamps,
      }).map((a) => a.key)
    ),
  ];
  assert.deepEqual(keys([]), [
    't7-r100-narrator',
    't7-r100-last-20',
    't7-r100-p110',
  ]);
  assert.deepEqual(keys([{ postId: 110, time: '10:00', rev: 1 }]), [
    't7-r100-narrator',
    't7-r100-last-20',
    't7-r100-p110.1',
  ]);
  assert.deepEqual(keys([{ postId: 100, time: '10:00', rev: 2 }]), [
    't7-r100.2-narrator',
    't7-r100.2-last-20',
    't7-r100.2-p110',
  ]);
}

console.log('adventurePostRound: ok');
