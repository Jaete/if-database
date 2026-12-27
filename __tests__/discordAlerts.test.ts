/**
 * Discord adapter and OAuth state with a fake Discord: no network, no database.
 */
import assert from 'node:assert/strict';
import {
  createDiscordAdapter,
  discordAuthorizeUrl,
  discordChannelUrl,
  discordConfig,
  discordContent,
  DiscordError,
  escapeDiscord,
} from '../lib/alertChannels/discord';
import {
  createOAuthState,
  verifyOAuthState,
  STATE_TTL_SECONDS,
} from '../lib/alertChannels/discordState';
import type { IAlertBroadcast } from '../lib/alertChannels/types';

process.env.JWT_SECRET = 'zz-test-secret';

const env = {
  DISCORD_BOT_TOKEN: 'zz-bot-token',
  DISCORD_CLIENT_ID: '111',
  DISCORD_CLIENT_SECRET: 'zz-secret',
  APP_PUBLIC_URL: 'https://app.invalid/',
  DISCORD_CHANNEL_ID: '900',
  DISCORD_GUILD_ID: '800',
  FORUM_ORIGIN: 'https://forum.invalid',
};

interface ICall {
  url: string;
  init: RequestInit;
}

function fake(
  answer: (call: ICall) => Promise<Response> | Response,
  extra: { now?: () => number } = {}
) {
  const calls: ICall[] = [];
  const adapter = createDiscordAdapter({
    env,
    ...extra,
    fetch: (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return answer({ url, init });
    }) as unknown as typeof fetch,
  });
  return { calls, adapter };
}

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status });

const message: IAlertBroadcast = {
  topicId: 1,
  topicTitle: 'A *Torre* @everyone',
  path: '/t1-x#9',
  sentence: '[aqui](https://evil.invalid) <@123> postou',
  mentions: ['5', '6', '5'],
  dedupeKey: 'a'.repeat(24),
};
const signal = () => AbortSignal.timeout(1000);
const send = (a: ReturnType<typeof fake>['adapter']) =>
  a.broadcast(message, { signal: signal() });
const content = (extra: Partial<IAlertBroadcast>) =>
  discordContent(
    {
      topicTitle: 'T',
      path: '/t1-x#9',
      sentence: 'Caine e o narrador Nocturne postaram',
      mentions: ['1'],
      ...extra,
    },
    env
  );
const first = (extra: Partial<IAlertBroadcast>) =>
  content(extra).content.replace('\nhttps://forum.invalid/t1-x#9', '');

let failed = 0;
async function test(name: string, fn: () => unknown) {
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

  await test('config needs the five variables; the server is optional', () => {
    assert.equal(discordConfig(env)?.appUrl, 'https://app.invalid');
    const optional = ['FORUM_ORIGIN', 'DISCORD_GUILD_ID'];
    for (const key of Object.keys(env).filter((k) => !optional.includes(k))) {
      assert.equal(discordConfig({ ...env, [key]: '' }), null, key);
    }
    assert.equal(
      discordConfig({ ...env, APP_PUBLIC_URL: 'http://app.invalid' }),
      null
    );
    assert.equal(
      discordConfig({ ...env, DISCORD_GUILD_ID: '' })?.guildId,
      null
    );
    assert.equal(
      discordChannelUrl(env),
      'https://discord.com/channels/800/900'
    );
    assert.equal(discordChannelUrl({ ...env, DISCORD_GUILD_ID: 'x' }), null);
  });

  await test('unavailable adapter never calls out', async () => {
    const adapter = createDiscordAdapter({
      env: {},
      fetch: (() => assert.fail('network')) as unknown as typeof fetch,
    });
    assert.equal(adapter.available(), false);
    assert.equal(await send(adapter), 'deferred');
    await assert.rejects(adapter.identify('c'), DiscordError);
  });

  await test('authorize URL: identify, fixed redirect', () => {
    const url = new URL(discordAuthorizeUrl(discordConfig(env)!, 'zz'));
    assert.equal(url.searchParams.get('scope'), 'identify');
    assert.equal(url.searchParams.get('state'), 'zz');
    assert.equal(url.searchParams.get('prompt'), 'consent');
    assert.equal(
      url.searchParams.get('redirect_uri'),
      'https://app.invalid/api/alerts/discord/callback'
    );
  });

  await test('posts in the one channel, pinging only the ids', async () => {
    const { adapter, calls } = fake(() => json(200, { id: '1' }));
    assert.equal(await send(adapter), 'sent');
    const body = JSON.parse(calls[0].init.body as string);
    assert.deepEqual(body.allowed_mentions, { parse: [], users: ['5', '6'] });
    assert.equal(body.flags, 4);
    assert.equal(body.enforce_nonce, true);
    assert.equal(body.nonce, message.dedupeKey);
    assert.ok(body.content.endsWith('\nhttps://forum.invalid/t1-x#9'));
    assert.ok(body.content.includes('\\<@123\\>'));
    assert.ok(!body.content.includes('](https://'));
    assert.ok(calls[0].url.endsWith('/channels/900/messages'));
  });

  await test('wording: state, names and who is pinged', () => {
    assert.equal(
      first({ state: { kind: 'lastPlayer', userId: '1', name: 'Fulano' } }),
      '**T**: Caine e o narrador Nocturne postaram. <@1>, só falta você!'
    );
    const both = content({
      mentions: ['1', '2'],
      state: { kind: 'lastPlayer', userId: '1' },
    });
    assert.ok(both.content.includes('<@1>, só falta você!\n<@2>\n'));
    assert.deepEqual(both.users, ['1', '2']);
    assert.equal(
      first({ state: { kind: 'lastPlayer', name: 'Fulano' } }),
      '**T**: Caine e o narrador Nocturne postaram. Só falta Fulano! <@1>'
    );
    assert.equal(
      first({ sentence: 'o narrador Nocturne postou', mentions: ['1', '2'] }),
      '**T**: o narrador Nocturne postou. <@1> <@2>'
    );
    assert.equal(
      first({
        sentence: 'Caine postou',
        state: { kind: 'allPosted', userId: '1' },
      }),
      '**T**: Caine postou. <@1>, todos os jogadores já postaram!'
    );
  });

  await test('escaping and link validation', () => {
    assert.equal(escapeDiscord('a*b_c\n<@1>'), 'a\\*b\\_c \\<@1\\>');
    assert.ok(!escapeDiscord('http://x discord.gg/y').includes('://'));
    for (const path of ['//evil.invalid', 'https://evil.invalid', '/\\evil']) {
      const { content: text } = content({ path });
      assert.ok(text.endsWith('\nhttps://forum.invalid/'), path);
    }
  });

  await test('channel refusals are configuration, retried', async () => {
    const warned: string[] = [];
    console.warn = (line: string) => void warned.push(line);
    for (const [status, code] of [
      [403, 50001],
      [403, 50013],
      [404, 10003],
    ]) {
      const { adapter } = fake(() => json(status, { code }));
      assert.deepEqual(await send(adapter), {
        retry: true,
        code: 'discord-config',
      });
      assert.equal(adapter.available(), true);
    }
    console.warn = () => {};
    assert.ok(warned[0].includes('DISCORD_CHANNEL_ID'));
    assert.ok(!warned.join().includes('zz-bot-token'));
  });

  await test('membership: yes, no, unknown; cached', async () => {
    let reply = json(200, {});
    let now = 0;
    const { adapter, calls } = fake(() => reply.clone(), { now: () => now });
    assert.equal(await adapter.isMember('5'), true);
    assert.equal(await adapter.isMember('5'), true);
    assert.equal(calls.length, 1);
    assert.ok(calls[0].url.endsWith('/guilds/800/members/5'));
    reply = json(404, { code: 10007 });
    now = 61_000;
    assert.equal(await adapter.isMember('5'), false);
    reply = json(404, { code: 10004 });
    assert.equal(await adapter.isMember('6'), null);
    assert.equal(await adapter.isMember('x'), null);
  });

  await test('429 waits retry_after; global holds other sends', async () => {
    const { adapter, calls } = fake(
      () => json(429, { retry_after: 1.5, global: true }),
      { now: () => 1000 }
    );
    const first = await send(adapter);
    assert.deepEqual(first, {
      retry: true,
      afterMs: 1500,
      code: 'discord-429',
    });
    assert.deepEqual(await send(adapter), first);
    assert.equal(calls.length, 1);
  });

  await test('5xx and network errors retry', async () => {
    const server = fake(() => json(502, {}));
    assert.deepEqual(await send(server.adapter), {
      retry: true,
      code: 'discord-502',
    });
    const down = fake(() => Promise.reject(new Error('zz-bot-token')));
    assert.deepEqual(await send(down.adapter), {
      retry: true,
      code: 'network',
    });
  });

  await test('401 disables the adapter', async () => {
    const { adapter, calls } = fake(() => json(401, {}));
    assert.equal(await send(adapter), 'deferred');
    assert.equal(adapter.available(), false);
    assert.equal(await send(adapter), 'deferred');
    assert.equal(calls.length, 1);
  });

  await test('at most two sends at once', async () => {
    let now = 0;
    let max = 0;
    const { adapter, calls } = fake(async () => {
      max = Math.max(max, (now += 1));
      await new Promise((r) => setTimeout(r, 10));
      now -= 1;
      return json(200, {});
    });
    const results = await Promise.all(
      Array.from({ length: 7 }, () => send(adapter))
    );
    assert.equal(max, 2);
    assert.equal(calls.length, 7);
    assert.ok(results.every((r) => r === 'sent'));
  });

  await test('an aborted waiter does not send', async () => {
    const { adapter, calls } = fake(async () => {
      await new Promise((r) => setTimeout(r, 20));
      return json(200, {});
    });
    const abort = new AbortController();
    const all = [
      send(adapter),
      send(adapter),
      adapter.broadcast(message, { signal: abort.signal }),
    ];
    abort.abort();
    assert.deepEqual((await Promise.all(all))[2], {
      retry: true,
      code: 'timeout',
    });
    assert.equal(calls.length, 2);
  });

  await test('identify keeps only id and username', async () => {
    const { adapter, calls } = fake(({ url }) => {
      if (url.endsWith('/oauth2/token')) {
        return json(200, { access_token: 'zz-access' });
      }
      return json(200, { id: '5', username: 'zz', email: 'x' });
    });
    assert.deepEqual(await adapter.identify('zz-code'), {
      userId: '5',
      username: 'zz',
    });
    const form = new URLSearchParams(calls[0].init.body as string);
    assert.equal(form.get('grant_type'), 'authorization_code');
    assert.equal(
      form.get('redirect_uri'),
      'https://app.invalid/api/alerts/discord/callback'
    );
    assert.equal(calls.length, 2);
  });

  await test('test mention pings only the account', async () => {
    const { adapter, calls } = fake(() => json(200, {}));
    assert.equal(await adapter.sendTest('5'), 'sent');
    const body = JSON.parse(calls[0].init.body as string);
    assert.ok(body.content.startsWith('<@5> teste'));
    assert.deepEqual(body.allowed_mentions.users, ['5']);
    assert.equal(body.nonce, undefined);
  });

  await test('identify failures carry only a code', async () => {
    const { adapter } = fake(() => json(400, { error: 'invalid_grant' }));
    await assert.rejects(adapter.identify('bad'), { code: 'token-400' });
  });

  await test('state is bound to account, value and time', () => {
    const { state, cookie } = createOAuthState(7, 0);
    assert.ok(verifyOAuthState(cookie, state, 7, 1));
    assert.ok(!verifyOAuthState(cookie, state, 8, 1));
    assert.ok(!verifyOAuthState(cookie, 'other', 7, 1));
    assert.ok(!verifyOAuthState(undefined, state, 7, 1));
    assert.ok(!verifyOAuthState(cookie, state, 7, STATE_TTL_SECONDS * 1000));
    assert.ok(
      !verifyOAuthState(cookie.replace('.7.', '.8.'), state, 8, 1),
      'forged owner'
    );
  });

  await test('adventure started: with and without the last poster', () => {
    const text = (started: { lastAuthor?: string }) =>
      discordContent(
        {
          topicTitle: 'O pinto',
          path: '/t393-o-pinto#3578',
          sentence: '',
          mentions: ['111', '222'],
          started,
        },
        {}
      ).content;
    const link = 'https://isekaifantasy.forumbrasil.net/t393-o-pinto#3578';
    assert.equal(
      text({}),
      `**O pinto**: A aventura começou! <@111> <@222>\n${link}`
    );
    assert.equal(
      text({ lastAuthor: 'Caine' }),
      `**O pinto**: A aventura começou! A última postagem é de Caine. <@111> <@222>\n${link}`
    );
  });

  if (failed) process.exit(1);
}

void main();
