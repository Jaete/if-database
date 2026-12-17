/**
 * Mensagens do fórum para o portal e atalhos que exigem login. Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import {
  appLinkPath,
  isRelayablePath,
  parseForumState,
} from '../lib/forumSession';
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

test('isRelayablePath: aceita caminhos do app, recusa o resto', () => {
  assert.equal(isRelayablePath('/monsters'), true);
  assert.equal(isRelayablePath('/classes?x=1#a'), true);
  for (const bad of [
    '//evil.com',
    'https://evil.com',
    'monsters',
    '/api/auth/forum/callback',
    '/\\evil',
    '\\evil',
    '/a\nb',
    '/' + 'a'.repeat(300),
  ]) {
    assert.equal(isRelayablePath(bad), false, bad);
  }
  assert.equal(isRelayablePath('/' + 'a'.repeat(299)), true);
});

test('appLinkPath: só links da origem do app', () => {
  const app = 'https://app.test';
  assert.equal(
    appLinkPath('https://app.test/monsters?q=1#x', app),
    '/monsters?q=1#x'
  );
  assert.equal(appLinkPath('/aventuras', app), '/aventuras');
  assert.equal(appLinkPath('https://evil.test/monsters', app), null);
  assert.equal(appLinkPath('https://app.test.evil.com/x', app), null);
  assert.equal(appLinkPath('https://app.test/api/auth/forum/x', app), null);
  assert.equal(appLinkPath('//evil.test/x', app), null);
  assert.equal(appLinkPath('javascript:alert(1)', app), null);
});

if (failed > 0) {
  console.error(`\n${failed} teste(s) falharam.`);
  process.exit(1);
}
