/**
 * Cofre de contas (rotas + serviço) contra o banco REAL, mas só em coleções
 * temporárias `zz_test_vault_*`, apagadas no fim: os modelos são registrados
 * sobre elas antes de importar as rotas; cookies e o perfil do fórum são
 * simulados. Roda com `npm run test:vault:db`; sem ALLOW_DB_TESTS=1, recusa.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import Module from 'node:module';
import { NextRequest } from 'next/server';
import mongoose, { type Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}
process.env.FORUM_VAULT_KEY = randomBytes(32).toString('base64');
process.env.JWT_SECRET ||= 'segredo-de-teste';

const ORIGIN = 'http://app.test';
let passed = 0;
const test = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ok  ${name}`);
  } catch (error) {
    console.error(`FAIL  ${name}\n`, error);
    process.exitCode = 1;
  }
};

type Doc = Record<string, unknown>;

// What `next/headers` sees: the cookies of the request being made.
let jar: Record<string, string> = {};
let FakeUser: Model<Doc>;
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  if (request === 'next/headers') {
    return {
      cookies: async () => ({
        get: (name: string) => (jar[name] ? { value: jar[name] } : undefined),
      }),
    };
  }
  if (/db\/users\/users$/.test(request)) {
    return { __esModule: true, default: FakeUser };
  }
  return originalLoad.call(this, request, ...rest);
};

const names: Record<number, string> = {
  901: 'ZzTest Alfa',
  902: 'ZzTest Beta',
  903: 'ZzTest <Gama>',
  904: 'ZzTest Delta',
};
globalThis.fetch = (async (url: string | URL) => {
  const id = Number(String(url).split('/u').pop());
  return new Response(
    `<title>Perfil - ${names[id].replace(/</g, '&lt;')}</title>`
  );
}) as typeof fetch;

function request(
  path: string,
  method = 'GET',
  body?: unknown,
  headers: Record<string, string> = {}
) {
  const cookie = Object.entries(jar)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return new NextRequest(`${ORIGIN}${path}`, {
    method,
    headers: { origin: ORIGIN, cookie, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const NAVIGATE = {
  'sec-fetch-mode': 'navigate',
  'sec-fetch-dest': 'document',
};

async function main() {
  await connectDB();
  const conn = mongoose.connection;
  const temp = <T>(name: string, schema: unknown, collection: string) =>
    conn.model(
      name,
      schema as mongoose.Schema,
      collection
    ) as unknown as Model<T>;

  const { ForumAccountLinkSchema } =
    await import('../db/forumAccountLinks/schema');
  const { VaultDeviceSchema } = await import('../db/vaultDevices/schema');
  const { VaultTicketSchema } = await import('../db/vaultTickets/schema');
  const { default: UserSchema } = await import('../db/users/schema');
  const links = temp<Doc>(
    'ForumAccountLink',
    ForumAccountLinkSchema,
    'zz_test_vault_links'
  );
  const devices = temp<Doc>(
    'VaultDevice',
    VaultDeviceSchema,
    'zz_test_vault_devices'
  );
  const tickets = temp<Doc>(
    'VaultTicket',
    VaultTicketSchema,
    'zz_test_vault_tickets'
  );
  FakeUser = temp<Doc>('ZzVaultUser', UserSchema, 'zz_test_vault_users');
  const all = [links, devices, tickets, FakeUser];
  for (const m of all) {
    assert.ok(m.collection.name.startsWith('zz_test_vault_'));
    await m.deleteMany({});
  }

  const { signToken } = await import('../services/auth.service');
  const { signEmbedToken } = await import('../services/forumAuth.service');
  const accounts = await import('../app/api/accounts/route');
  const account = await import('../app/api/accounts/[forumUserId]/route');
  const authorise = await import('../app/api/accounts/authorise/route');
  const pending = await import('../app/api/accounts/pending/route');
  const confirm = await import('../app/api/accounts/confirm/route');
  const restart = await import('../app/api/accounts/restart/route');
  const embed = await import('../app/api/embed/accounts/route');
  const embedSwitch = await import('../app/api/embed/accounts/switch/route');
  const trocar = await import('../app/contas/trocar/route');
  const unlockRoute =
    await import('../app/api/accounts/[forumUserId]/unlock/route');
  const deviceRoute = await import('../app/api/accounts/device/route');

  const prove = (id: number) => {
    jar.session = signToken({
      username: names[id],
      role: 'viewer',
      provider: 'forum',
      via: 'proof',
      provenForumUserId: id,
    });
  };
  const keepCookies = (response: {
    cookies: { getAll(): { name: string; value: string }[] };
  }) => {
    for (const c of response.cookies.getAll()) {
      if (c.value) jar[c.name] = c.value;
      else delete jar[c.name];
    }
  };
  const call = async (response: Promise<Response>) => {
    const res =
      (await response) as unknown as import('next/server').NextResponse;
    keepCookies(res);
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) as Doc };
  };
  const go = async (
    path: string,
    headers: Record<string, string> = NAVIGATE
  ) => {
    const res = await trocar.GET(request(path, 'GET', undefined, headers));
    keepCookies(res);
    return { status: res.status, html: await res.text() };
  };

  const params = (id: number) => ({
    params: Promise.resolve({ forumUserId: String(id) }),
  });
  const unlock = (id: number, password: string) =>
    call(
      unlockRoute.POST(
        request(`/api/accounts/${id}/unlock`, 'POST', { password }),
        params(id)
      )
    );
  const embedMint = (target: number, password?: string) =>
    call(
      embedSwitch.POST(
        request('/api/embed/accounts/switch', 'POST', {
          target: String(target),
          ...(password === undefined ? {} : { password }),
        })
      )
    );
  const sha = (value: string) =>
    createHash('sha256').update(value).digest('hex');

  try {
    await test('sem prova nada é criado', async () => {
      jar = {};
      const res = await call(
        accounts.POST(request('/api/accounts', 'POST', { password: 'a' }))
      );
      assert.equal(res.status, 401);
      assert.equal(await links.countDocuments(), 0);
    });

    await test('outra origem e campo que não é texto são recusados', async () => {
      prove(901);
      const cross = await call(
        accounts.POST(
          request(
            '/api/accounts',
            'POST',
            { password: 'a' },
            { origin: 'http://evil.test' }
          )
        )
      );
      assert.equal(cross.status, 403);
      const typed = await call(
        accounts.POST(
          request('/api/accounts', 'POST', { password: { $ne: '' } })
        )
      );
      assert.equal(typed.status, 400);
    });

    let deviceA = '';
    await test('primeira conta cria o grupo e autoriza o navegador', async () => {
      const res = await call(
        accounts.POST(
          request('/api/accounts', 'POST', { password: 'senha-alfa' })
        )
      );
      assert.equal(res.status, 201);
      deviceA = jar.vault_device;
      assert.ok(deviceA);
      const raw = JSON.stringify(await links.find().select('+secret').lean());
      assert.ok(!raw.includes('senha-alfa'));
      assert.ok(!JSON.stringify(await devices.find().lean()).includes(deviceA));
    });

    await test('só a prova, sem o navegador, não lista nem altera', async () => {
      delete jar.vault_device;
      const list = await call(accounts.GET(request('/api/accounts')));
      assert.equal(list.body.state, 'unauthorised');
      assert.equal(list.body.accounts, undefined);
      const patch = await call(
        account.PATCH(
          request('/api/accounts/901', 'PATCH', { password: 'x' }),
          { params: Promise.resolve({ forumUserId: '901' }) }
        )
      );
      assert.equal(patch.status, 403);
    });

    await test('autorizar: 5 tentativas erradas por hora', async () => {
      const attempt = (password: string) =>
        call(
          authorise.POST(
            request('/api/accounts/authorise', 'POST', { password })
          )
        );
      for (let i = 0; i < 5; i += 1) {
        assert.equal((await attempt('errada')).status, 403);
      }
      assert.equal((await attempt('senha-alfa')).status, 429);
      await tickets.deleteMany({ kind: 'hit' });
      assert.equal((await attempt('senha-alfa')).status, 200);
      deviceA = jar.vault_device;
    });

    let switchToken = '';
    await test('pendente + troca: token de uso único, preso ao navegador', async () => {
      const res = await call(
        pending.POST(
          request('/api/accounts/pending', 'POST', {
            username: 'zztest beta',
            password: 'senha-"beta"',
          })
        )
      );
      assert.equal(res.status, 201);
      assert.ok(!res.text.includes('senha-'));
      const url = String(res.body.url);
      switchToken = url.split('t=')[1];

      assert.equal((await go(url, {})).status, 400);
      delete jar.vault_device;
      const stranger = await go(url);
      assert.equal(stranger.status, 403);
      assert.ok(!stranger.html.includes('<form'));

      jar.vault_device = deviceA;
      const ok = await go(url);
      assert.equal(ok.status, 200);
      assert.ok(ok.html.includes('value="senha-&quot;beta&quot;"'));
      assert.ok(ok.html.includes('path=%2Fcontas%2Fconfirmar'));
      assert.equal(jar.session, undefined);
      assert.equal((await go(url)).status, 400);
      assert.ok(switchToken);
    });

    await test('confirmar: exige o nome digitado e a prova de B', async () => {
      prove(903);
      const wrong = await call(
        confirm.POST(request('/api/accounts/confirm', 'POST', {}))
      );
      assert.equal(wrong.body.error, 'nome_diferente');
      prove(902);
      const preview = await call(confirm.GET(request('/api/accounts/confirm')));
      assert.equal(preview.body.matches, true);
      const done = await call(
        confirm.POST(request('/api/accounts/confirm', 'POST', {}))
      );
      assert.equal(done.status, 200);
      const list = await call(accounts.GET(request('/api/accounts')));
      assert.equal(list.body.state, 'ready');
      assert.equal((list.body.accounts as Doc[]).length, 2);
      assert.ok(!/senha|secret|"data"/.test(list.text));
    });

    const embedSession = (id: number) => {
      jar.embed_session = signEmbedToken({
        forumUserId: id,
        username: names[id],
      });
    };

    await test('embed: exige autorização própria; aceita expect do grupo', async () => {
      await FakeUser.create({
        username: names[901],
        forumUserId: 901,
        provider: 'forum',
      });
      jar = {};
      embedSession(901);
      const closed = await call(embed.GET(request('/api/embed/accounts')));
      assert.equal(closed.body.state, 'unauthorised');
      const denied = await call(
        embedSwitch.POST(
          request('/api/embed/accounts/switch', 'POST', { target: '902' })
        )
      );
      assert.equal(denied.status, 403);
      const auth = await call(
        embed.POST(
          request('/api/embed/accounts', 'POST', { password: 'senha-alfa' })
        )
      );
      assert.equal(auth.status, 200);
      const list = await call(
        embed.GET(request('/api/embed/accounts?expect=902'))
      );
      assert.equal(list.body.current, 902);
      const other = await call(
        embed.GET(request('/api/embed/accounts?expect=903'))
      );
      assert.equal(other.status, 409);
    });

    await test('embed: conta bloqueada só abre com a própria senha', async () => {
      const list = await call(embed.GET(request('/api/embed/accounts')));
      const locked = (list.body.accounts as Doc[]).map((a) => a.locked);
      assert.deepEqual(locked, [false, true]);
      assert.equal((await embedMint(902)).body.error, 'conta_bloqueada');
      const wrong = await embedMint(902, 'senha-alfa');
      assert.equal(wrong.body.error, 'senha_incorreta');
      assert.equal((await tickets.countDocuments({ kind: 'hit' })) > 0, true);
      // Typed: the token also unlocks it on the first party device.
      const typed = await embedMint(902, 'senha-"beta"');
      assert.equal(typed.status, 200);
      jar.vault_device = deviceA;
      assert.equal((await go(String(typed.body.url))).status, 200);
      assert.equal((await embedMint(902)).status, 200);
      delete jar.vault_device;
      await tickets.deleteMany({ kind: { $in: ['hit', 'switch'] } });
    });

    await test('troca pelo embed: precisa do cookie de primeira parte; máximo de 3', async () => {
      const mint = async () =>
        String(
          (
            await call(
              embedSwitch.POST(
                request('/api/embed/accounts/switch', 'POST', {
                  target: '902',
                })
              )
            )
          ).body.url
        );
      const url = await mint();
      assert.equal((await go(url)).status, 403);
      // The embed cookie does not stand in for the first party one.
      jar.vault_device = jar.vault_device_embed;
      assert.equal((await go(url)).status, 403);
      jar.vault_device = deviceA;
      assert.equal((await go(`${url}&voltar=%2Ft5-cena`)).status, 200);
      assert.equal((await go(await mint())).status, 200);
      assert.equal((await go(await mint())).status, 200);
      assert.equal((await go(await mint())).status, 429);
    });

    await test('autorizado com a senha de B não troca para A', async () => {
      const keep = jar;
      jar = {};
      await tickets.deleteMany({ kind: 'hit' });
      prove(901);
      await call(
        authorise.POST(
          request('/api/accounts/authorise', 'POST', {
            password: 'senha-"beta"',
          })
        )
      );
      const list = await call(accounts.GET(request('/api/accounts')));
      assert.deepEqual(
        (list.body.accounts as Doc[]).map((a) => a.locked),
        [true, false]
      );
      embedSession(901);
      await call(
        embed.POST(
          request('/api/embed/accounts', 'POST', {
            password: 'senha-"beta"',
          })
        )
      );
      assert.equal((await embedMint(901)).body.error, 'conta_bloqueada');

      // /contas/trocar refuses too, whatever minted the token.
      const { mintSwitch, findDevice } =
        await import('../services/accountVault.service');
      const app = await findDevice(jar.vault_device, 'app');
      assert.ok(app);
      const forced = await mintSwitch({ ...app, unlocked: [901, 902] }, 901);
      const refused = await go(`/contas/trocar?t=${forced.token}`);
      assert.equal(refused.status, 403);
      assert.ok(!refused.html.includes('senha-alfa'));
      assert.ok(!refused.html.includes('<form'));

      // Editing the record does not unlock: the MAC stops matching.
      const record = await devices
        .findOne({ tokenHash: app.tokenHash })
        .lean<Doc>();
      await devices.updateOne(
        { tokenHash: app.tokenHash },
        { $set: { unlocked: [901, 902] } }
      );
      assert.equal(await findDevice(jar.vault_device, 'app'), null);
      await devices.updateOne(
        { tokenHash: app.tokenHash },
        { $set: { unlocked: record!.unlocked, groupId: 'outro' } }
      );
      assert.equal(await findDevice(jar.vault_device, 'app'), null);
      await devices.updateOne(
        { tokenHash: app.tokenHash },
        { $set: { groupId: record!.groupId } }
      );

      for (let i = 0; i < 5; i += 1) {
        assert.equal((await unlock(901, 'errada')).status, 403);
      }
      assert.equal((await unlock(901, 'senha-alfa')).status, 429);
      await tickets.deleteMany({ kind: 'hit' });
      assert.equal((await unlock(901, 'senha-alfa')).status, 200);
      const after = await findDevice(jar.vault_device, 'app');
      assert.deepEqual(after?.unlocked, [901, 902]);
      await tickets.deleteMany({ kind: { $in: ['hit', 'switch'] } });
      jar = keep;
    });

    await test('banco sozinho não forja navegador', async () => {
      const { findDevice } = await import('../services/accountVault.service');
      const forged = randomBytes(32).toString('base64url');
      const any = await devices.findOne({ channel: 'app' }).lean<Doc>();
      await devices.create({
        tokenHash: sha(forged),
        mac: sha('x'),
        groupId: any!.groupId,
        channel: 'app',
        expiresAt: new Date(Date.now() + 60_000),
      });
      assert.equal(await findDevice(forged, 'app'), null);
      await devices.deleteOne({ tokenHash: sha(forged) });
    });

    await test('trocar a senha ou remover derruba os outros navegadores', async () => {
      const { findDevice, issueDevice, mintSwitch } =
        await import('../services/accountVault.service');
      const keep = jar;
      jar = { vault_device: deviceA };
      prove(901);
      const here = await findDevice(deviceA, 'app');
      assert.ok(here);
      const other = () => issueDevice(here.groupId, 'embed', [901, 902]);
      const change = [
        () =>
          call(
            account.PATCH(
              request('/api/accounts/902', 'PATCH', { password: 'nova' }),
              params(902)
            )
          ),
        () =>
          call(
            account.DELETE(request('/api/accounts/902', 'DELETE'), params(902))
          ),
      ];
      const linked = await links
        .findOne({ forumUserId: 902 })
        .select('+secret')
        .lean<Doc>();
      for (const run of change) {
        const stranger = await other();
        const ticket = await mintSwitch({ ...here, unlocked: [901, 902] }, 901);
        assert.equal((await run()).status, 200);
        assert.equal(await findDevice(stranger, 'embed'), null);
        assert.ok(await findDevice(deviceA, 'app'));
        assert.equal(
          (await go(`/contas/trocar?t=${ticket.token}`)).status,
          400
        );
      }
      // Removed here: no longer unlocked, should it come back.
      assert.deepEqual((await findDevice(deviceA, 'app'))?.unlocked, [901]);
      await links.create(linked!);
      jar = keep;
    });

    await test('outra conta no mesmo navegador não vê o nome pendente', async () => {
      const keep = jar;
      jar = { vault_device: deviceA };
      prove(901);
      await call(
        pending.POST(
          request('/api/accounts/pending', 'POST', {
            username: names[903],
            password: 'x',
          })
        )
      );
      prove(904);
      const other = await call(accounts.GET(request('/api/accounts')));
      assert.equal(other.body.pending, null);
      assert.equal(other.body.currentName, names[904]);
      prove(903);
      const typed = await call(accounts.GET(request('/api/accounts')));
      assert.deepEqual(typed.body.pending, { username: names[903] });
      await call(pending.DELETE(request('/api/accounts/pending', 'DELETE')));
      jar = keep;
    });

    await test('desconectar este navegador revoga só o cookie dele', async () => {
      const { findDevice, issueDevice } =
        await import('../services/accountVault.service');
      const here = await findDevice(deviceA, 'app');
      const mine = await issueDevice(here!.groupId, 'app', [901]);
      const framed = await issueDevice(here!.groupId, 'embed', [901]);
      const keep = jar;
      jar = { vault_device: mine };
      await call(deviceRoute.DELETE(request('/api/accounts/device', 'DELETE')));
      assert.equal(jar.vault_device, undefined);
      assert.equal(await findDevice(mine, 'app'), null);
      jar = { vault_device_embed: framed };
      await call(embed.DELETE(request('/api/embed/accounts', 'DELETE')));
      assert.equal(jar.vault_device_embed, undefined);
      assert.equal(await findDevice(framed, 'embed'), null);
      assert.ok(await findDevice(deviceA, 'app'));
      jar = keep;
    });

    await test('B em outro grupo: recusa até pedir a remoção', async () => {
      const deviceAlfa = deviceA;
      jar = {};
      prove(903);
      await call(
        accounts.POST(
          request('/api/accounts', 'POST', { password: 'senha-gama' })
        )
      );
      await call(
        pending.POST(
          request('/api/accounts/pending', 'POST', {
            username: names[902],
            password: 'senha-nova',
          })
        )
      );
      prove(902);
      const refused = await call(
        confirm.POST(request('/api/accounts/confirm', 'POST', {}))
      );
      assert.equal(refused.body.error, 'em_outro_grupo');
      const moved = await call(
        confirm.POST(
          request('/api/accounts/confirm', 'POST', { takeOver: 'yes' })
        )
      );
      assert.equal(moved.status, 200);
      assert.equal(await links.countDocuments({ forumUserId: 902 }), 1);
      deviceA = deviceAlfa;
    });

    await test('recomeçar tira só a própria conta, apenas com a prova', async () => {
      jar = {};
      prove(901);
      const res = await call(
        restart.POST(request('/api/accounts/restart', 'POST', {}))
      );
      assert.deepEqual(res.body, { ok: true });
      assert.equal(await links.countDocuments({ forumUserId: 901 }), 0);
      assert.equal(await links.countDocuments(), 2);
    });

    await test('apagar tudo remove senhas e navegadores', async () => {
      prove(903);
      await call(
        authorise.POST(
          request('/api/accounts/authorise', 'POST', {
            password: 'senha-gama',
          })
        )
      );
      const res = await call(
        accounts.DELETE(request('/api/accounts', 'DELETE'))
      );
      assert.equal(res.status, 200);
      assert.equal(await links.countDocuments(), 0);
      assert.equal(await devices.countDocuments(), 0);
      assert.equal(jar.vault_device, undefined);
    });
  } finally {
    for (const m of all) await m.collection.drop().catch(() => {});
    await disconnectDB();
  }
  console.log(`${passed} testes passaram.`);
}

main().catch(async (error) => {
  console.error(error);
  await disconnectDB();
  process.exit(1);
});
