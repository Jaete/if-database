/** De quem é a vez numa aventura, do ponto de vista de uma pessoa. */
import assert from 'node:assert/strict';
import { adventureTurn, isViewerTurn } from '../lib/adventureTurn';

let failed = 0;
const test = (name: string, fn: () => void) => {
  try {
    fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

const NARRATOR = 1;
const ME = 2;
const sheet = (id: number, status: string | null = 'approved') => ({
  ownerForumUserId: id,
  status,
});
const turn = (
  userId: number,
  postedUserIds: number[],
  people = [sheet(ME), sheet(3), sheet(4)]
) =>
  adventureTurn({
    userId,
    narratorUserId: NARRATOR,
    people,
    watch: { roundPostId: 100, postedUserIds },
  });

test('rodada não lida: sem leitura, com problema ou sem post do narrador', () => {
  for (const watch of [
    null,
    undefined,
    { problem: 'login', roundPostId: 100, postedUserIds: [ME] },
    { roundPostId: null, postedUserIds: [] },
  ]) {
    const result = adventureTurn({
      userId: ME,
      narratorUserId: NARRATOR,
      people: [sheet(ME)],
      watch,
    });
    assert.deepEqual(result, {
      state: 'unread',
      posted: 0,
      total: 1,
      missing: 1,
    });
  }
});

test('jogador: só falta você, falta você e mais N, você já postou', () => {
  assert.equal(turn(ME, [3, 4]).state, 'onlyYou');
  assert.deepEqual(turn(ME, []), {
    state: 'youAndOthers',
    posted: 0,
    total: 3,
    missing: 3,
  });
  assert.equal(turn(ME, [ME]).state, 'youPosted');
});

test('todos postaram: vez do narrador', () => {
  assert.equal(turn(ME, [ME, 3, 4]).state, 'narratorTurn');
  assert.equal(turn(NARRATOR, [ME, 3, 4]).state, 'yourNarration');
});

test('narrador esperando jogadores', () => {
  assert.deepEqual(turn(NARRATOR, [3]), {
    state: 'waitingPlayers',
    posted: 1,
    total: 3,
    missing: 2,
  });
});

test('quem não é esperado na rodada só vê o andamento', () => {
  assert.equal(turn(9, [3]).state, 'playersPosting');
});

test('só contam fichas aprovadas ou antigas, sem o narrador nem intrusos', () => {
  const people = [
    sheet(ME, null),
    sheet(3, 'draft'),
    sheet(NARRATOR),
    sheet(ME),
  ];
  assert.deepEqual(turn(ME, [3, 99], people), {
    state: 'onlyYou',
    posted: 0,
    total: 1,
    missing: 1,
  });
});

test('sem jogadores', () => {
  assert.equal(turn(NARRATOR, [], []).state, 'noPlayers');
});

test('destaque só quando a vez é de quem olha', () => {
  assert.equal(isViewerTurn('onlyYou'), true);
  assert.equal(isViewerTurn('youAndOthers'), true);
  assert.equal(isViewerTurn('yourNarration'), true);
  assert.equal(isViewerTurn('narratorTurn'), false);
  assert.equal(isViewerTurn('youPosted'), false);
});

process.exit(failed ? 1 : 0);
