/**
 * Mensagens do fórum para o portal e atalhos que exigem login. Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import { parseForumState } from '../lib/forumSession';
import { visibleShortcuts } from '../lib/portalFeeds';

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

const state = (viewer: unknown, extra: Record<string, unknown> = {}) => ({
  source: 'ifdb-forum',
  type: 'state',
  viewer,
  ...extra,
});

test('parseForumState: logado, com avatar https', () => {
  assert.deepEqual(
    parseForumState(
      state(
        {
          loggedIn: true,
          username: ' Nocturne ',
          avatar: 'https://2img.net/u/1.jpg',
        },
        { simple: true }
      )
    ),
    {
      viewer: {
        loggedIn: true,
        username: 'Nocturne',
        avatar: 'https://2img.net/u/1.jpg',
      },
      simple: true,
    }
  );
});

test('parseForumState: avatar que não é https vira null', () => {
  for (const avatar of ['javascript:alert(1)', 'http://x/a.jpg', '', 42]) {
    const parsed = parseForumState(
      state({ loggedIn: true, username: 'A', avatar })
    );
    assert.ok(parsed?.viewer.loggedIn);
    assert.equal(parsed.viewer.loggedIn && parsed.viewer.avatar, null);
  }
});

test('parseForumState: sem nome ou deslogado conta como visitante', () => {
  assert.deepEqual(parseForumState(state({ loggedIn: true, username: '' })), {
    viewer: { loggedIn: false },
    simple: false,
  });
  assert.deepEqual(parseForumState(state({ loggedIn: 1, username: 'A' })), {
    viewer: { loggedIn: false },
    simple: false,
  });
});

test('parseForumState: ignora o que não é a mensagem do fórum', () => {
  assert.equal(parseForumState(null), null);
  assert.equal(parseForumState({ source: 'ifdb-embed', type: 'state' }), null);
  assert.equal(
    parseForumState({ source: 'ifdb-forum', type: 'hello', viewer: {} }),
    null
  );
});

test('visibleShortcuts: "mine" só para quem está logado', () => {
  assert.deepEqual(visibleShortcuts(['mine', 'unanswered'], true), [
    'mine',
    'unanswered',
  ]);
  assert.deepEqual(visibleShortcuts(['mine', 'unanswered'], false), [
    'unanswered',
  ]);
  assert.deepEqual(visibleShortcuts(['mine'], null), []);
});

if (failed > 0) {
  console.error(`\n${failed} teste(s) falharam.`);
  process.exit(1);
}
