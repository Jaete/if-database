/**
 * No app session without proof of the forum account. No network and no
 * database: the forum profile pages, the users collection and `next/headers`
 * are all simulated. Run with `npm run test:forum-login`.
 */
import assert from 'node:assert/strict';
import Module from 'node:module';
import { NextRequest, type NextResponse } from 'next/server';

process.env.JWT_SECRET = 'zz-test-secret';
process.env.FORUM_ORIGIN = 'https://forum.invalid';
process.env.NEXT_PUBLIC_FORUM_SSO_URL = 'https://forum.invalid/?ifdb_sso=1';

// ===== fake users collection =====
interface IRow {
  _id: number;
  username: string;
  role: string;
  provider?: string;
  password?: string;
  forumUserId?: number;
  save: () => Promise<void>;
}
let rows: IRow[] = [];
const row = (data: Omit<IRow, '_id' | 'save'>): IRow => {
  const created = { ...data, _id: rows.length + 1, save: async () => {} };
  rows.push(created);
  return created;
};
const match = (r: IRow, query: Record<string, unknown>) =>
  Object.entries(query).every(([k, v]) => r[k as keyof IRow] === v);
const FakeUser = {
  findOne(query: Record<string, unknown>) {
    const found = rows.find((r) => match(r, query)) ?? null;
    const chain = {
      select: () => chain,
      lean: () => chain,
      then: (resolve: (value: IRow | null) => unknown) => resolve(found),
    };
    return chain;
  },
  create: async (data: Omit<IRow, '_id' | 'save'>) => row(data),
  updateOne: async () => ({ modifiedCount: 0 }),
};

// ===== fake cookies() =====
const jar = new Map<string, string>();
// Work queued with after(): there is no request scope here to run it.
const deferred: Array<() => unknown> = [];
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  if (request === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) =>
          jar.has(name) ? { value: jar.get(name)! } : undefined,
        set: (name: string, value: string) => void jar.set(name, value),
        delete: (name: string) => void jar.delete(name),
      }),
    };
  }
  if (request === 'next/server') {
    return {
      ...(originalLoad.call(this, request, ...rest) as object),
      after: (task: () => unknown) => void deferred.push(task),
    };
  }
  if (/db\/users\/users$/.test(request)) {
    return { __esModule: true, default: FakeUser };
  }
  if (/lib\/db$/.test(request)) return { connectDB: async () => {} };
  if (/db\/portal\/portals$/.test(request)) {
    return { __esModule: true, default: { exists: async () => null } };
  }
  return originalLoad.call(this, request, ...rest);
};

// ===== fake forum =====
const profiles = new Map<number, { username: string; field: string }>();
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = String(input);
  const id = Number(/^https:\/\/forum\.invalid\/u(\d+)$/.exec(url)?.[1]);
  const profile = profiles.get(id);
  if (!profile) return new Response('', { status: 404 });
  return new Response(
    `<title>Perfil - ${profile.username}</title><dl id="field_id5">` +
      `<div class="field_uneditable">${profile.field}</div></dl>`
  );
}) as typeof fetch;

const APP = 'https://app.invalid';
const get = (path: string, cookie?: string, referer?: string) =>
  new NextRequest(APP + path, {
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(referer ? { referer } : {}),
    },
  });
// What a browser sends on the cross-origin navigation from the SSO page.
const FORUM_REFERER = 'https://forum.invalid/';
const fromForum = (path: string) => get(path, undefined, FORUM_REFERER);
const post = (path: string, body: unknown) =>
  new NextRequest(APP + path, {
    method: 'POST',
    body: JSON.stringify(body),
  });
const cookieOf = (res: NextResponse, name: string) =>
  res.cookies.get(name)?.value;

let failed = 0;
const test = async (name: string, fn: () => Promise<void>) => {
  rows = [];
  profiles.clear();
  jar.clear();
  deferred.length = 0;
  try {
    await fn();
    console.log(`  ok  ${name}`);
  } catch (e) {
    failed += 1;
    console.error(`FAIL  ${name}\n`, e);
  }
};

async function main() {
  const auth = await import('../services/auth.service');
  const forum = await import('../services/forumAuth.service');
  const { safeReturnPath } = await import('../lib/safePath');
  const ticketRoute = await import('../app/api/auth/forum/ticket/route');
  const callback = await import('../app/api/auth/forum/callback/route');
  const init = await import('../app/api/auth/forum/verify-init/route');
  const verifyCb = await import('../app/api/auth/forum/verify-callback/route');
  const embed = await import('../app/api/auth/forum/embed-session/route');
  const collect = await import('../app/api/auth/forum/collect/route');
  const verify = await import('../app/api/auth/verify/route');
  const logout = await import('../app/api/auth/logout/route');

  const ticketFor = async (username: string, forumUserId: number) => {
    const res = await ticketRoute.POST(
      post('/api/auth/forum/ticket', { username, forumUserId })
    );
    return (await res.json()).ticket as string;
  };
  const byLink = async (ticket: string, proof?: string, path = '/itens') =>
    callback.GET(
      get(
        `/api/auth/forum/callback?ticket=${ticket}&path=${encodeURIComponent(path)}`,
        proof ? `${forum.PROOF_COOKIE}=${proof}` : undefined
      )
    );
  /** The whole handshake of the real owner of `id`. */
  const prove = async (id: number, username: string, path = '/itens') => {
    const res = await init.POST(
      post('/api/auth/forum/verify-init', { forumUserId: id })
    );
    const { nonce, ticket } = await res.json();
    profiles.set(id, { username, field: nonce });
    const url = `/api/auth/forum/verify-callback?ticket=${ticket}&path=${encodeURIComponent(path)}`;
    return { url, ticket, response: await verifyCb.GET(fromForum(url)) };
  };

  await test('ticket forjado não abre sessão nem grava nada', async () => {
    const victim = row({
      username: 'Vitima',
      role: 'narrator',
      provider: 'forum',
      forumUserId: 7,
    });
    const res = await byLink(await ticketFor('NovoNome', 7));
    assert.equal(cookieOf(res, auth.COOKIE_NAME), undefined);
    assert.equal(cookieOf(res, forum.PROOF_COOKIE), undefined);
    assert.equal(victim.username, 'Vitima');
    assert.equal(rows.length, 1);
    assert.equal(
      res.headers.get('location'),
      'https://forum.invalid/?ifdb_sso=1&path=%2Fitens'
    );
  });

  await test('nonce abre a sessão e grava a prova', async () => {
    const { response } = await prove(7, 'Dono');
    assert.equal(response.headers.get('location'), '/itens');
    const claim = auth.verifyToken(cookieOf(response, auth.COOKIE_NAME)!);
    assert.equal(claim?.via, 'proof');
    assert.equal(claim?.provenForumUserId, 7);
    const proof = cookieOf(response, forum.PROOF_COOKIE)!;
    assert.equal(forum.verifyProofToken(proof), 7);

    const linked = await byLink(await ticketFor('Dono', 7), proof);
    assert.equal(linked.headers.get('location'), '/itens');
    const again = auth.verifyToken(cookieOf(linked, auth.COOKIE_NAME)!);
    assert.equal(again?.provenForumUserId, 7);
  });

  await test('prova de outro id não vale', async () => {
    row({ username: 'Outro', role: 'viewer', forumUserId: 8 });
    const res = await byLink(
      await ticketFor('Outro', 8),
      forum.signProofToken(7)
    );
    assert.equal(cookieOf(res, auth.COOKIE_NAME), undefined);
    const fake = await byLink(await ticketFor('Outro', 8), 'x.y');
    assert.equal(cookieOf(fake, auth.COOKIE_NAME), undefined);
  });

  await test('falha nas telas de contas volta a elas, não ao login do app', async () => {
    for (const path of ['/contas', '/contas/confirmar']) {
      const url = `/api/auth/forum/verify-callback?ticket=x&path=${encodeURIComponent(`${path}?voltar=%2Fforum`)}`;
      const res = await verifyCb.GET(fromForum(url));
      assert.equal(
        res.headers.get('location'),
        `${path}?sso_error=ticket_invalido`
      );
    }
  });

  await test('perfil sem o nonce não abre sessão', async () => {
    const res = await init.POST(
      post('/api/auth/forum/verify-init', { forumUserId: 7 })
    );
    const { ticket } = await res.json();
    profiles.set(7, { username: 'Vitima', field: 'outra coisa' });
    const out = await verifyCb.GET(
      fromForum(`/api/auth/forum/verify-callback?ticket=${ticket}`)
    );
    assert.equal(out.headers.get('location'), '/?sso_error=prova_falhou');
    assert.equal(cookieOf(out, auth.COOKIE_NAME), undefined);
  });

  await test('falha com destino /avisos volta para /avisos', async () => {
    for (const [path, location] of [
      ['/avisos?confirmada=1', '/avisos?sso_error=prova_falhou'],
      ['/avisos-outro', '/?sso_error=prova_falhou'],
      ['//evil.invalid/avisos', '/?sso_error=prova_falhou'],
    ]) {
      const res = await init.POST(
        post('/api/auth/forum/verify-init', { forumUserId: 7 })
      );
      const { ticket } = await res.json();
      profiles.set(7, { username: 'Vitima', field: 'outra coisa' });
      const url = `/api/auth/forum/verify-callback?ticket=${ticket}&path=${encodeURIComponent(path)}`;
      const out = await verifyCb.GET(fromForum(url));
      assert.equal(out.headers.get('location'), location);
      assert.equal(cookieOf(out, auth.COOKIE_NAME), undefined);
    }
  });

  await test('o mesmo nonce não abre uma segunda sessão', async () => {
    const { url, ticket } = await prove(7, 'Dono');
    const replay = await verifyCb.GET(fromForum(url));
    assert.equal(cookieOf(replay, auth.COOKIE_NAME), undefined);
    const inEmbed = await embed.POST(
      post('/api/auth/forum/embed-session', { ticket })
    );
    assert.equal(inEmbed.status, 400);
  });

  await test('verify reassina preservando a prova', async () => {
    const { response } = await prove(7, 'Dono');
    jar.set(auth.COOKIE_NAME, cookieOf(response, auth.COOKIE_NAME)!);
    assert.equal(await auth.getProvenForumUser(), 7);
    assert.equal((await verify.GET()).status, 200);
    assert.equal(await auth.getProvenForumUser(), 7);
  });

  await test('verify responde antes de consultar o cargo no fórum', async () => {
    const { response } = await prove(7, 'Dono');
    jar.set(auth.COOKIE_NAME, cookieOf(response, auth.COOKIE_NAME)!);
    const realFetch = globalThis.fetch;
    let forumReads = 0;
    globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
      forumReads += 1;
      return realFetch(...args);
    }) as typeof fetch;
    try {
      assert.equal((await verify.GET()).status, 200);
      assert.equal(forumReads, 0);
      assert.equal(deferred.length, 1);
      await deferred[0]();
      assert.equal(forumReads, 1);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  await test('sessão antiga do fórum é recusada; local continua', async () => {
    row({ username: 'Dono', role: 'viewer', forumUserId: 7, password: 'a:b' });
    jar.set(
      auth.COOKIE_NAME,
      auth.signToken({ username: 'Dono', role: 'viewer', provider: 'forum' })
    );
    assert.equal(await auth.getAuthorizedSession(), null);
    jar.set(
      auth.COOKIE_NAME,
      auth.signToken({ username: 'Dono', role: 'viewer', provider: 'local' })
    );
    assert.ok(await auth.getAuthorizedSession());
    assert.equal(await auth.getProvenForumUser(), null);
  });

  await test('login com senha não conta como prova', async () => {
    row({
      username: 'admin',
      role: 'admin',
      provider: 'forum',
      forumUserId: 7,
      password: auth.hashPassword('senha'),
    });
    const result = await auth.authenticateUser('admin', 'senha');
    jar.set(auth.COOKIE_NAME, result.token!);
    assert.equal((await verify.GET()).status, 200);
    assert.ok(await auth.getAuthorizedSession());
    assert.equal(await auth.getProvenForumUser(), null);
  });

  await test('getProvenForumUser recusa operar sem JWT_SECRET', async () => {
    delete process.env.JWT_SECRET;
    try {
      await assert.rejects(auth.getProvenForumUser());
    } finally {
      process.env.JWT_SECRET = 'zz-test-secret';
    }
  });

  await test('collect usa o nome do perfil, não o enviado', async () => {
    const other = row({ username: 'Cobicado', role: 'viewer' });
    profiles.set(9, { username: 'Real', field: '' });
    const res = await collect.POST(
      post('/api/auth/forum/collect', {
        username: 'Cobicado',
        forumUserId: 9,
      })
    );
    assert.equal(res.status, 200);
    assert.equal(other.forumUserId, undefined);
    assert.equal(rows.find((r) => r.forumUserId === 9)?.username, 'Real');
  });

  await test('quem prova o nome retoma conta de senha comum', async () => {
    const squat = row({ username: 'Dono', role: 'viewer', password: 'a:b' });
    const staff = row({ username: 'Chefe', role: 'admin', password: 'a:b' });
    await prove(7, 'Dono');
    await prove(8, 'Chefe');
    assert.equal(squat.password, undefined);
    assert.equal(staff.password, 'a:b');
    assert.equal(staff.forumUserId, undefined);
    assert.equal(rows.find((r) => r.forumUserId === 8)?.username, 'Chefe (8)');
  });

  await test('sessão de quem ocupou o nome cai quando o dono prova', async () => {
    row({
      username: 'Dono',
      role: 'viewer',
      provider: 'local',
      password: 'a:b',
    });
    const passwordToken = auth.signToken({
      username: 'Dono',
      role: 'viewer',
      provider: 'local',
      via: 'password',
    });
    const oldToken = auth.signToken({
      username: 'Dono',
      role: 'viewer',
      provider: 'local',
    });
    jar.set(auth.COOKIE_NAME, passwordToken);
    assert.ok(await auth.getAuthorizedSession());
    await prove(7, 'Dono');
    for (const token of [passwordToken, oldToken]) {
      jar.set(auth.COOKIE_NAME, token);
      assert.equal(await auth.getAuthorizedSession(), null);
      assert.equal((await verify.GET()).status, 401);
    }
  });

  await test('nome já vinculado a outro id não é tomado', async () => {
    for (const role of ['viewer', 'admin']) {
      rows = [];
      const owner = row({
        username: 'Dono',
        role,
        provider: 'forum',
        forumUserId: 1,
      });
      profiles.set(7, { username: 'Dono', field: '' });
      const res = await collect.POST(
        post('/api/auth/forum/collect', { forumUserId: 7 })
      );
      assert.equal(res.status, 409);
      assert.equal(rows.length, 1);

      row({ username: 'Dono (7)', role: 'viewer' });
      const { response } = await prove(7, 'Dono');
      const claim = auth.verifyToken(cookieOf(response, auth.COOKIE_NAME)!);
      assert.equal(claim?.username, 'Dono (7-2)');
      assert.equal(claim?.role, 'viewer');
      assert.equal(owner.forumUserId, 1);
    }
  });

  await test('verify-callback exige Referer do fórum', async () => {
    const res = await init.POST(
      post('/api/auth/forum/verify-init', { forumUserId: 7 })
    );
    const { nonce, ticket } = await res.json();
    profiles.set(7, { username: 'Atacante', field: nonce });
    const url = `/api/auth/forum/verify-callback?ticket=${ticket}`;
    for (const referer of [
      undefined,
      'https://evil.invalid/',
      'https://forum.invalid.evil.com/',
      'http://forum.invalid/',
      'lixo',
    ]) {
      const out = await verifyCb.GET(get(url, undefined, referer));
      assert.equal(
        out.headers.get('location'),
        '/?sso_error=origem_invalida',
        String(referer)
      );
      assert.equal(cookieOf(out, auth.COOKIE_NAME), undefined);
    }
    // The refusals did not burn the nonce.
    const ok = await verifyCb.GET(fromForum(url));
    assert.ok(cookieOf(ok, auth.COOKIE_NAME));
  });

  await test('entidades do título são decodificadas', async () => {
    const account = row({
      username: `D'Ávila & "Cia"`,
      role: 'viewer',
      forumUserId: 7,
    });
    profiles.set(7, {
      username: 'D&#39;&#xC1;vila &amp; &quot;Cia&quot;',
      field: '',
    });
    const profile = await forum.readForumProfile(7);
    assert.equal(profile?.username, account.username);
    await collect.POST(post('/api/auth/forum/collect', { forumUserId: 7 }));
    assert.equal(account.username, `D'Ávila & "Cia"`);
    profiles.set(7, { username: 'a &amp;lt; b', field: '' });
    assert.equal((await forum.readForumProfile(7))?.username, 'a &lt; b');
  });

  await test('collect e verify-init têm limite por IP', async () => {
    const from = (ip: string, path: string) =>
      new NextRequest(APP + path, {
        method: 'POST',
        headers: { 'x-forwarded-for': ip },
        body: JSON.stringify({ forumUserId: 7 }),
      });
    profiles.set(7, { username: 'Dono', field: '' });
    for (const [route, path, limit] of [
      [collect, '/api/auth/forum/collect', 20],
      [init, '/api/auth/forum/verify-init', 30],
    ] as const) {
      for (let i = 0; i < limit; i += 1) {
        assert.equal((await route.POST(from('10.0.0.1', path))).status, 200);
      }
      assert.equal((await route.POST(from('10.0.0.1', path))).status, 429);
      assert.equal((await route.POST(from('10.0.0.2', path))).status, 200);
    }
  });

  await test('produção sem JWT_SECRET falha no uso', async () => {
    const env = process.env as Record<string, string | undefined>;
    const before = env.NODE_ENV;
    const token = auth.signToken({
      username: 'x',
      role: 'viewer',
      provider: 'local',
    });
    delete env.JWT_SECRET;
    env.NODE_ENV = 'production';
    try {
      assert.throws(() =>
        auth.signToken({ username: 'x', role: 'viewer', provider: 'local' })
      );
      assert.throws(() => auth.verifyToken(token));
      assert.throws(() => forum.signProofToken(1));
      assert.equal(forum.verifyProofToken('a.b'), null);
      env.NODE_ENV = 'development';
      assert.doesNotThrow(() => forum.signProofToken(1));
    } finally {
      env.NODE_ENV = before;
      env.JWT_SECRET = 'zz-test-secret';
    }
  });

  await test('sair esquece a prova do navegador', async () => {
    const res = await logout.POST();
    assert.equal(res.cookies.get(forum.PROOF_COOKIE)?.value, '');
  });

  await test('open redirect recusado', async () => {
    for (const bad of [
      '//evil.com',
      '/\\evil.com',
      '\\\\evil.com',
      'https://evil.com',
      '/\t/evil.com',
      '/..//evil.com',
      '/api/auth/forum/callback',
      '',
    ]) {
      assert.equal(safeReturnPath(bad), '/', JSON.stringify(bad));
    }
    assert.equal(safeReturnPath('/itens?a=1#b'), '/itens?a=1#b');
    const { response } = await prove(7, 'Dono', '//evil.com');
    assert.equal(response.headers.get('location'), '/');
  });

  if (failed) process.exit(1);
}

void main();
