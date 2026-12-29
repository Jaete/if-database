/**
 * Mensagens do fórum para o portal e atalhos que exigem login. Roda com `npm run test:portal`.
 */
import assert from 'node:assert/strict';
import {
  appLinkPath,
  isRelayablePath,
  parseForumState,
} from '../lib/forumSession';
import {
  alertLabel,
  applyAlertOp,
  cleanAlerts,
  parseAlertIds,
} from '../lib/portalAlerts';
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

test('parseForumState: admin só com o booleano true e logado', () => {
  const viewer = (extra: Record<string, unknown>) =>
    parseForumState(state({ loggedIn: true, username: 'A', ...extra }))?.viewer;
  assert.deepEqual(viewer({ admin: true }), {
    loggedIn: true,
    username: 'A',
    avatar: null,
    admin: true,
  });
  for (const admin of [undefined, false, 1, 'true', '/admin/?tid=x']) {
    assert.equal('admin' in (viewer({ admin }) ?? {}), false, String(admin));
  }
  assert.deepEqual(
    parseForumState(state({ loggedIn: false, admin: true }))?.viewer,
    { loggedIn: false }
  );
});

test('parseForumState: staff só com o booleano true e logado', () => {
  const viewer = (extra: Record<string, unknown>) =>
    parseForumState(state({ loggedIn: true, username: 'A', ...extra }))?.viewer;
  assert.equal('staff' in (viewer({ staff: true }) ?? {}), true);
  for (const staff of [undefined, false, 1, 'true']) {
    assert.equal('staff' in (viewer({ staff }) ?? {}), false, String(staff));
  }
});

const member = (forumUserId: unknown) => ({
  loggedIn: true,
  username: 'A',
  forumUserId,
});

test('parseForumState: id do fórum liga o sino, com as listas filtradas', () => {
  const marks = { dismissed: ['t1-r2-all', 'a b', 3, ''], seen: 'x' };
  assert.deepEqual(
    parseForumState(state(member(42), { alerts: marks }))?.alerts,
    { userId: 42, dismissed: ['t1-r2-all'], seen: [], read: [] }
  );
  assert.deepEqual(parseForumState(state(member(999_999_999)))?.alerts, {
    userId: 999_999_999,
    dismissed: [],
    seen: [],
    read: [],
  });
});

test('parseForumState: sem id válido ou deslogado não há sino', () => {
  for (const id of [undefined, 0, -1, 1.5, '42', 1e9, NaN]) {
    const parsed = parseForumState(state(member(id)));
    assert.equal(parsed?.viewer.loggedIn, true);
    assert.equal(parsed && 'alerts' in parsed, false, String(id));
  }
  const out = parseForumState(state({ loggedIn: false, forumUserId: 42 }));
  assert.equal(out && 'alerts' in out, false);
});

test('parseAlertIds: os 50 mais novos', () => {
  const ids = Array.from({ length: 60 }, (_, i) => `id${i}`);
  assert.deepEqual(parseAlertIds(ids), ids.slice(10));
});

test('applyAlertOp: dispensar, desfazer, marcar visto e lido', () => {
  const start = { dismissed: ['a'], seen: [], read: [] };
  const off = applyAlertOp(start, 'dismiss', ['a', 'b']);
  assert.deepEqual(off.dismissed, ['a', 'b']);
  assert.deepEqual(applyAlertOp(off, 'restore', ['a']).dismissed, ['b']);
  assert.deepEqual(applyAlertOp(off, 'seen', ['c']), {
    dismissed: ['a', 'b'],
    seen: ['c'],
    read: [],
  });
  assert.deepEqual(applyAlertOp(off, 'read', ['d']).read, ['d']);
});

test('cleanAlerts: só tipos conhecidos e caminhos de tópico', () => {
  const alert = (extra: Record<string, unknown>) => ({
    id: 't1-r2-all',
    kind: 'allPosted',
    topicTitle: 'Aventura',
    path: '/t1-aventura#2',
    ...extra,
  });
  const out = cleanAlerts({
    alerts: [
      alert({}),
      alert({ path: '//evil.com' }),
      alert({ path: 'https://evil.com/t1-a#2' }),
      alert({ kind: 'toString' }),
      alert({ id: 'a"]b' }),
      alert({ topicTitle: 1 }),
      null,
    ],
  });
  assert.deepEqual(
    out.map((a) => a.path),
    ['/t1-aventura#2', '', '']
  );
  assert.deepEqual(cleanAlerts(null), []);
});

test('alertLabel: com e sem autor', () => {
  const base = { id: 'a', title: 't', path: '' };
  assert.equal(
    alertLabel({ ...base, kind: 'playerPosted', actor: 'Ana' }),
    'Ana postou'
  );
  assert.equal(
    alertLabel({ ...base, kind: 'narratorPosted', actor: 'Zé' }),
    'O narrador Zé postou'
  );
  assert.equal(
    alertLabel({ ...base, kind: 'lastPlayer', actor: '' }),
    'Só falta você!'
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

test('parseForumState: tema escolhido no fórum', () => {
  const guest = { loggedIn: false };
  assert.equal(
    parseForumState(state(guest, { theme: 'claro' }))?.theme,
    'light'
  );
  assert.equal(
    parseForumState(state(guest, { theme: 'escuro' }))?.theme,
    'dark'
  );
  for (const theme of [undefined, null, 'light', 1]) {
    assert.equal(parseForumState(state(guest, { theme }))?.theme, undefined);
  }
});

if (failed > 0) {
  console.error(`\n${failed} teste(s) falharam.`);
  process.exit(1);
}
