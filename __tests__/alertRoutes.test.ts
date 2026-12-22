/**
 * Authorization and OAuth flow of the `/api/alerts` management routes. No
 * network and no database: `next/headers`, the services and Discord are fakes.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { NextRequest } from 'next/server';

process.env.JWT_SECRET = 'zz-test-secret';
process.env.DISCORD_BOT_TOKEN = 'zz-bot-token';
process.env.DISCORD_CLIENT_ID = '111';
process.env.DISCORD_CLIENT_SECRET = 'zz-secret';
process.env.APP_PUBLIC_URL = 'https://app.invalid';
process.env.DISCORD_CHANNEL_ID = '900';
process.env.DISCORD_GUILD_ID = '800';
delete process.env.DISCORD_INVITE_URL;

const CHANNEL = 'a'.repeat(24);
const OWNER = 7;

class AlertChannelError extends Error {
  constructor(public code: string) {
    super(code);
  }
}
const writes: string[] = [];
const channel = {
  _id: CHANNEL,
  forumUserId: OWNER,
  type: 'discord',
  status: 'active',
  kinds: ['allPosted'],
  mutedTopicIds: [],
  createdAt: new Date(0),
  discord: { userId: '555', username: 'zz-disc' },
};
const own = async (user: number, id: string) => {
  if (user !== OWNER || id !== CHANNEL) {
    throw new AlertChannelError('not-found');
  }
  return channel;
};
const write =
  (name: string) =>
  async (user: number, id: string): Promise<void> => {
    await own(user, id);
    writes.push(name);
  };

const fakeChannels = {
  AlertChannelError,
  ownChannel: own,
  listChannels: async (user: number) => (user === OWNER ? [channel] : []),
  pauseChannel: write('pause'),
  resumeChannel: write('resume'),
  removeChannel: write('remove'),
  updateChannelPreferences: write('prefs'),
  connectDiscordChannel: async (user: number) => {
    writes.push(`connect:${user}`);
    return channel;
  },
};

const jar = new Map<string, string>();
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  if (request === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) =>
          jar.has(name) ? { value: jar.get(name)! } : undefined,
      }),
    };
  }
  if (request.endsWith('alertChannels.service')) return fakeChannels;
  if (request.endsWith('adventureAlerts.service')) {
    return {
      findActiveAdventuresFor: async () => [
        { forumTopicId: 3, topicTitle: 'zz-mesa' },
      ],
    };
  }
  if (request.endsWith('lib/db')) return { connectDB: async () => {} };
  if (request.endsWith('db/users/users')) {
    return {
      __esModule: true,
      default: {
        findOne: () => ({
          select: () => ({ lean: async () => ({ username: 'zz-nome' }) }),
        }),
      },
    };
  }
  return originalLoad.call(this, request, ...rest);
};

let discordStatus = 200;
let member = true;
const posted: { content: string; allowed_mentions: unknown }[] = [];
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const answer = (status: number, body: object) =>
    new Response(JSON.stringify(body), { status });
  if (url.endsWith('/oauth2/token')) {
    return answer(200, { access_token: 'zz-access' });
  }
  if (url.endsWith('/users/@me')) {
    return answer(200, { id: '555', username: 'zz-disc' });
  }
  if (url.includes('/members/')) {
    return member ? answer(200, {}) : answer(404, { code: 10007 });
  }
  assert.ok(url.endsWith('/channels/900/messages'));
  posted.push(JSON.parse(init.body as string));
  return discordStatus === 200
    ? answer(200, { id: '1' })
    : answer(discordStatus, { code: 50013 });
}) as unknown as typeof fetch;

const req = (
  path: string,
  method = 'GET',
  body?: object,
  origin: string | null = 'https://app.invalid'
) =>
  new NextRequest(`https://app.invalid${path}`, {
    method,
    headers: origin ? { origin } : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
const params = (id = CHANNEL) => ({ params: Promise.resolve({ id }) });

let failed = 0;
async function test(name: string, fn: () => Promise<void>) {
  jar.clear();
  writes.length = 0;
  discordStatus = 200;
  member = true;
  posted.length = 0;
  try {
    await fn();
    console.log(`ok - ${name}`);
  } catch (error) {
    failed += 1;
    console.error(`FAIL - ${name}`, error);
  }
}

async function main() {
  console.warn = () => {};
  const { signToken, COOKIE_NAME } = await import('../services/auth.service');
  const list = await import('../app/api/alerts/channels/route');
  const one = await import('../app/api/alerts/channels/[id]/route');
  const tester = await import('../app/api/alerts/channels/[id]/test/route');
  const connect = await import('../app/api/alerts/discord/connect/route');
  const callback = await import('../app/api/alerts/discord/callback/route');
  const { STATE_COOKIE } = await import('../lib/alertChannels/discordState');

  const login = (id: number | null) =>
    jar.set(
      COOKIE_NAME,
      signToken({
        username: 'zz',
        role: 'player',
        provider: id ? 'forum' : 'local',
        ...(id
          ? { via: 'proof' as const, provenForumUserId: id }
          : { via: 'password' as const }),
      })
    );

  const all = () => [
    list.GET(),
    one.PATCH(req('/x', 'PATCH', { paused: true }), params()),
    one.DELETE(req('/x', 'DELETE'), params()),
    tester.POST(req('/x', 'POST'), params()),
    connect.GET(),
  ];

  await test('401 without session, 403 without proof', async () => {
    for (const res of await Promise.all(all())) assert.equal(res.status, 401);
    login(null);
    for (const res of await Promise.all(all())) {
      assert.equal(res.status, 403);
      assert.deepEqual(await res.json(), { error: 'conta não confirmada' });
    }
    assert.deepEqual(writes, []);
  });

  await test('writes refuse a foreign or missing origin', async () => {
    login(OWNER);
    for (const origin of ['https://evil.invalid', null]) {
      const res = await one.DELETE(
        req('/x', 'DELETE', undefined, origin),
        params()
      );
      assert.equal(res.status, 403);
    }
    assert.deepEqual(writes, []);
  });

  await test('list exposes only safe fields', async () => {
    login(OWNER);
    const body = await (await list.GET()).json();
    assert.equal(body.account.name, 'zz-nome');
    assert.deepEqual(body.channels[0].discord, { username: 'zz-disc' });
    assert.ok(!JSON.stringify(body.channels).match(/555|forumUserId/));
    assert.ok(!JSON.stringify(body).match(/555|zz-bot-token|zz-secret/));
    assert.deepEqual(body.adventures, [
      { topicId: 3, title: 'zz-mesa', narrator: false },
    ]);
    assert.deepEqual(body.discord, {
      available: true,
      channelUrl: 'https://discord.com/channels/800/900',
      inviteUrl: null,
      member: true,
    });
  });

  await test("someone else's channel is 404", async () => {
    login(OWNER + 1);
    const responses = await Promise.all([
      one.PATCH(req('/x', 'PATCH', { paused: true }), params()),
      one.DELETE(req('/x', 'DELETE'), params()),
      tester.POST(req('/x', 'POST'), params()),
    ]);
    for (const res of responses) assert.equal(res.status, 404);
    assert.deepEqual(writes, []);
  });

  await test('PATCH validates and ignores no client identity', async () => {
    login(OWNER);
    for (const body of [
      { forumUserId: 1 },
      { kinds: ['x'] },
      { mutedTopicIds: [-1] },
      { paused: 'yes' },
    ]) {
      const res = await one.PATCH(req('/x', 'PATCH', body), params());
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    const ok = await one.PATCH(
      req('/x', 'PATCH', { kinds: [], mutedTopicIds: [3], paused: false }),
      params()
    );
    assert.equal(ok.status, 200);
    assert.deepEqual(writes, ['prefs', 'resume']);
  });

  await test('test mention: config error, then 3 per account', async () => {
    login(OWNER);
    const post = () => tester.POST(req('/x', 'POST'), params());
    discordStatus = 403;
    assert.equal((await post()).status, 503);
    discordStatus = 200;
    assert.equal((await (await post()).json()).result, 'sent');
    assert.equal((await post()).status, 200);
    assert.equal((await post()).status, 429);
    assert.equal(posted.length, 3);
    assert.deepEqual(posted[0].allowed_mentions, {
      parse: [],
      users: ['555'],
    });
    assert.deepEqual(writes, []);
  });

  const start = async () => {
    const res = await connect.GET();
    const url = new URL(res.headers.get('location')!);
    const cookie = res.cookies.get(STATE_COOKIE)!;
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.sameSite, 'lax');
    assert.equal(
      url.searchParams.get('redirect_uri'),
      'https://app.invalid/api/alerts/discord/callback'
    );
    return { state: url.searchParams.get('state')!, cookie: cookie.value };
  };
  const back = async (query: string, cookie?: string) => {
    const request = req(`/api/alerts/discord/callback?${query}`);
    if (cookie) request.cookies.set(STATE_COOKIE, cookie);
    const res = await callback.GET(request);
    return res.headers.get('location');
  };

  await test('callback links only the account that started', async () => {
    login(OWNER);
    const { state, cookie } = await start();
    const q = `code=zz&state=${state}`;
    assert.equal(await back(q), '/avisos?discord=estado-invalido');
    assert.equal(
      await back('code=zz&state=forged', cookie),
      '/avisos?discord=estado-invalido'
    );
    login(OWNER + 1);
    assert.equal(await back(q, cookie), '/avisos?discord=estado-invalido');
    jar.clear();
    assert.equal(await back(q, cookie), '/avisos?discord=sessao');
    assert.deepEqual(writes, []);
    login(OWNER);
    assert.equal(
      await back(`error=access_denied&state=${state}`, cookie),
      '/avisos?discord=cancelado'
    );
    assert.equal(await back(q, cookie), '/avisos?discord=conectado');
    assert.deepEqual(writes, [`connect:${OWNER}`]);
    // Linking posts nothing where everyone reads.
    assert.equal(posted.length, 0);
  });

  await test('linking from outside the server says so', async () => {
    login(OWNER);
    const { state, cookie } = await start();
    member = false;
    // Drops the membership cached by the list above.
    globalThis.__ifdbDiscordAdapter = undefined;
    assert.equal(
      await back(`code=zz&state=${state}`, cookie),
      '/avisos?discord=conectado-fora-do-servidor'
    );
    assert.deepEqual(writes, [`connect:${OWNER}`]);
  });

  await test('without the variables nothing breaks', async () => {
    login(OWNER);
    const token = process.env.DISCORD_BOT_TOKEN;
    delete process.env.DISCORD_BOT_TOKEN;
    const res = await connect.GET();
    assert.equal(res.headers.get('location'), '/avisos?discord=indisponivel');
    assert.equal((await (await list.GET()).json()).discord.available, false);
    const sent = await tester.POST(req('/x', 'POST'), params());
    assert.equal(sent.status, 503);
    process.env.DISCORD_BOT_TOKEN = token;
  });

  if (failed) process.exit(1);
}

void main();
