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
// Never a real message: the provider is answered by the fake fetch below.
process.env.BREVO_API_KEY = 'chave-de-teste';
process.env.MAIL_FROM = 'app@example.test';
process.env.APP_PUBLIC_URL = 'https://app.test';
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
interface IMail {
  to: string;
  subject: string;
  text: string;
}
const outbox: IMail[] = [];
let mailDown = false;
globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
  if (String(url).includes('api.brevo.com')) {
    if (mailDown) return new Response('{}', { status: 500 });
    const body = JSON.parse(String(init?.body));
    outbox.push({
      to: body.to[0].email,
      subject: body.subject,
      text: body.textContent,
    });
    return new Response('{}', { status: 201 });
  }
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
  const { VaultEmailSchema } = await import('../db/vaultEmails/schema');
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
  const emails = temp<Doc>(
    'VaultEmail',
    VaultEmailSchema,
    'zz_test_vault_emails'
  );
  const all = [links, devices, tickets, emails, FakeUser];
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
  const appSwitch = await import('../app/api/accounts/switch/route');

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
  const embedMint = (target: number) =>
    call(
      embedSwitch.POST(
        request('/api/embed/accounts/switch', 'POST', {
          target: String(target),
        })
      )
    );
  const emailRoute = await import('../app/api/accounts/email/route');
  const emailConfirm = await import('../app/api/accounts/email/confirm/route');
  const revoke = await import('../app/contas/desconectar/route');

  // Two linked accounts, one alone, and one user per role to sign in as.
  const seedLinked = async () => {
    for (const m of all) await m.deleteMany({});
    const NOTICE = 'zz-grupo-secreto';
    const secret = (data: string) => ({
      kid: 'zz-kid',
      iv: 'zz-iv',
      tag: 'zz-tag',
      data,
    });
    for (const [forumUserId, groupId] of [
      [901, NOTICE],
      [902, NOTICE],
      [903, 'zz-sozinha'],
    ] as const) {
      await links.create({
        groupId,
        forumUserId,
        forumUsername: names[forumUserId],
        secret: secret(`zz-cifra-${forumUserId}`),
      });
    }
    await FakeUser.create({
      username: names[901],
      role: 'viewer',
      forumUserId: 901,
      password: 'zz-hash:zz',
    });
    for (const role of ['viewer', 'narrator', 'editor', 'admin']) {
      await FakeUser.create({
        username: `zz-${role}`,
        role,
        password: 'zz-hash:zz',
      });
    }
    return {
      NOTICE,
      seeded: ['zz-cifra', 'zz-kid', 'zz-iv', 'zz-tag', 'zz-hash'],
    };
  };
  const signIn = (user: string, claimed = user) => {
    jar.session = signToken({
      username: `zz-${user}`,
      role: claimed,
      provider: 'local',
      via: 'password',
    });
  };

  const codeFor = (to: string) => {
    const mail = [...outbox]
      .reverse()
      .find((m) => m.to === to && m.subject.includes('código'));
    assert.ok(mail, `sem código para ${to}`);
    return mail.text.match(/\b\d{6}\b/)![0];
  };
  const wrongCode = (code: string) => (code === '000000' ? '111111' : '000000');
  /** Waits of the limits are not waited for. */
  const skipLimits = () => tickets.deleteMany({ kind: 'hit' });
  const askEmail = async (email: string) => {
    await skipLimits();
    return call(
      emailRoute.POST(request('/api/accounts/email', 'POST', { email }))
    );
  };
  const post = (body: Doc) =>
    call(accounts.POST(request('/api/accounts', 'POST', body)));
  const signup = async (email: string, password: string) => {
    const sent = await askEmail(email);
    assert.equal(sent.status, 202);
    return post({
      password,
      challenge: sent.body.challenge,
      code: codeFor(email),
    });
  };
  const authoriseStep = async (body: Doc) =>
    call(authorise.POST(request('/api/accounts/authorise', 'POST', body)));
  /** Password and then code, as a person does it. */
  const enter = async (
    step: (body: Doc) => ReturnType<typeof call>,
    password: string,
    email: string
  ) => {
    await skipLimits();
    const sent = await step({ password });
    assert.equal(sent.status, 202);
    return step({ challenge: sent.body.challenge, code: codeFor(email) });
  };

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

    await test('sem e-mail confirmado nenhuma senha é salva', async () => {
      prove(901);
      const res = await post({ password: 'senha-alfa' });
      assert.equal(res.body.error, 'email_pendente');
      assert.equal(await links.countDocuments(), 0);
    });

    await test('envio: falha não trava; reenvio e endereço têm limite', async () => {
      prove(901);
      mailDown = true;
      const failed = await askEmail('dono@example.test');
      assert.equal(failed.body.error, 'email_falhou');
      assert.equal(await tickets.countDocuments({ kind: 'code' }), 0);
      mailDown = false;
      assert.equal((await askEmail('dono@example.test')).status, 202);
      const again = await call(
        emailRoute.POST(
          request('/api/accounts/email', 'POST', {
            email: 'dono@example.test',
          })
        )
      );
      assert.equal(again.body.error, 'aguarde_reenvio');
      assert.ok(!again.text.includes('dono@'));
      // The same mailbox asked by other accounts, "+tag" included.
      const drop = () =>
        tickets.deleteMany({ rateKey: { $regex: '^mail(wait|for):' } });
      let last = 202;
      for (let i = 0; i < 9 && last === 202; i += 1) {
        await drop();
        prove(901 + (i % 4));
        last = (
          await call(
            emailRoute.POST(
              request('/api/accounts/email', 'POST', {
                email: `dono+${i}@example.test`,
              })
            )
          )
        ).status;
      }
      assert.equal(last, 429);
      await skipLimits();
    });

    await test('código: 5 tentativas, uso único, expira, só HMAC no banco', async () => {
      prove(901);
      const sent = await askEmail('dono@example.test');
      const code = codeFor('dono@example.test');
      const raw = JSON.stringify(await tickets.find().select('+secret').lean());
      assert.ok(!raw.includes(code) && !raw.includes('dono@'));
      assert.ok(!raw.includes(sha(code)));
      const attempt = (value: string) =>
        post({
          password: 'senha-alfa',
          challenge: sent.body.challenge,
          code: value,
        });
      for (let i = 0; i < 5; i += 1) {
        assert.equal(
          (await attempt(wrongCode(code))).body.error,
          'codigo_incorreto'
        );
      }
      assert.equal((await attempt(code)).body.error, 'codigo_expirado');

      const second = await askEmail('dono@example.test');
      await tickets.updateMany(
        { kind: 'code' },
        { $set: { expiresAt: new Date(Date.now() - 1000) } }
      );
      const late = await post({
        password: 'senha-alfa',
        challenge: second.body.challenge,
        code: codeFor('dono@example.test'),
      });
      assert.equal(late.body.error, 'codigo_expirado');
      // Another account cannot use the handle.
      const third = await askEmail('dono@example.test');
      prove(904);
      const stolen = await post({
        password: 'x',
        challenge: third.body.challenge,
        code: codeFor('dono@example.test'),
      });
      assert.equal(stolen.body.error, 'codigo_expirado');
      assert.equal(await links.countDocuments(), 0);
      await skipLimits();
    });

    let deviceA = '';
    await test('primeira conta cria o grupo e autoriza o navegador', async () => {
      prove(901);
      const res = await signup('dono@example.test', 'senha-alfa');
      assert.equal(res.status, 201);
      const stored = JSON.stringify(
        await emails.find().select('+secret').lean()
      );
      assert.ok(!stored.includes('dono@'));
      assert.match(outbox.at(-1)!.text, /senha do fórum foi salva/);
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
      const attempt = (password: string) => authoriseStep({ password });
      await skipLimits();
      for (let i = 0; i < 5; i += 1) {
        assert.equal((await attempt('errada')).status, 403);
      }
      assert.equal((await attempt('senha-alfa')).status, 429);
      await skipLimits();
      const sent = await attempt('senha-alfa');
      assert.equal(sent.status, 202);
      assert.equal(sent.body.email, 'do***@ex***.test');
      // The password alone lets nothing in.
      assert.equal(jar.vault_device, undefined);
      const done = await authoriseStep({
        challenge: sent.body.challenge,
        code: codeFor('dono@example.test'),
      });
      assert.equal(done.status, 200);
      assert.match(outbox.at(-1)!.text, /novo navegador foi autorizado/);
      deviceA = jar.vault_device;
      assert.ok(deviceA);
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

    await test('embed: a sessão de um membro lista e pede a troca, sem senha', async () => {
      await FakeUser.create({
        username: names[901],
        forumUserId: 901,
        provider: 'forum',
      });
      await FakeUser.create({
        username: names[903],
        forumUserId: 903,
        provider: 'forum',
      });
      jar = {};
      assert.equal(
        (await call(embed.GET(request('/api/embed/accounts')))).status,
        401
      );
      embedSession(903);
      assert.equal(
        (await call(embed.GET(request('/api/embed/accounts')))).body.state,
        'none'
      );
      assert.equal((await embedMint(901)).body.error, 'outra_conta');
      embedSession(901);
      const list = await call(
        embed.GET(request('/api/embed/accounts?expect=902'))
      );
      assert.equal(list.body.state, 'ready');
      assert.equal(list.body.current, 902);
      assert.equal((list.body.accounts as Doc[]).length, 2);
      assert.ok(!/senha|secret|locked|"data"/.test(list.text));
      const other = await call(
        embed.GET(request('/api/embed/accounts?expect=903'))
      );
      assert.equal(other.status, 409);
      const minted = await embedMint(902);
      assert.equal(minted.status, 200);
      assert.ok(!minted.text.includes('senha-'));
      assert.equal((await embedMint(903)).status, 404);
      await tickets.deleteMany({ kind: { $in: ['hit', 'switch'] } });
    });

    await test('troca: só o navegador autorizado decifra; máximo de 3', async () => {
      const mint = async () => String((await embedMint(902)).body.url);
      const url = await mint();
      assert.equal((await go(url)).status, 403);
      jar.vault_device = deviceA;
      assert.equal((await go(`${url}&voltar=%2Ft5-cena`)).status, 200);
      assert.equal((await go(await mint())).status, 200);
      assert.equal((await go(await mint())).status, 200);
      assert.equal((await go(await mint())).status, 429);
      await tickets.deleteMany({ kind: { $in: ['hit', 'switch'] } });
    });

    await test('autorizado com a senha de B não troca para A', async () => {
      const keep = jar;
      jar = {};
      await tickets.deleteMany({ kind: 'hit' });
      prove(901);
      await enter(authoriseStep, 'senha-"beta"', 'dono@example.test');
      const list = await call(accounts.GET(request('/api/accounts')));
      assert.deepEqual(
        (list.body.accounts as Doc[]).map((a) => a.locked),
        [true, false]
      );
      // The panel asks for it anyway: the refusal is at /contas/trocar.
      embedSession(901);
      assert.equal((await embedMint(901)).status, 200);

      // /contas/trocar refuses too, whatever minted the token.
      const { mintSwitch, findDevice } =
        await import('../services/accountVault.service');
      const app = await findDevice(jar.vault_device);
      assert.ok(app);
      const forced = await mintSwitch(app.groupId, 901);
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
      assert.equal(await findDevice(jar.vault_device), null);
      await devices.updateOne(
        { tokenHash: app.tokenHash },
        { $set: { unlocked: record!.unlocked, groupId: 'outro' } }
      );
      assert.equal(await findDevice(jar.vault_device), null);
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
      const after = await findDevice(jar.vault_device);
      assert.deepEqual(after?.unlocked, [901, 902]);
      await tickets.deleteMany({ kind: { $in: ['hit', 'switch'] } });
      jar = keep;
    });

    await test('banco sozinho não forja navegador', async () => {
      const { findDevice } = await import('../services/accountVault.service');
      const forged = randomBytes(32).toString('base64url');
      const any = await devices.findOne().lean<Doc>();
      await devices.create({
        tokenHash: sha(forged),
        mac: sha('x'),
        groupId: any!.groupId,
        expiresAt: new Date(Date.now() + 60_000),
      });
      assert.equal(await findDevice(forged), null);
      await devices.deleteOne({ tokenHash: sha(forged) });
    });

    await test('trocar a senha ou remover derruba os outros navegadores', async () => {
      const { findDevice, issueDevice, mintSwitch } =
        await import('../services/accountVault.service');
      const keep = jar;
      jar = { vault_device: deviceA };
      prove(901);
      const here = await findDevice(deviceA);
      assert.ok(here);
      const other = () => issueDevice(here.groupId, [901, 902]);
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
        const ticket = await mintSwitch(here.groupId, 901);
        assert.equal((await run()).status, 200);
        assert.equal(await findDevice(stranger), null);
        assert.ok(await findDevice(deviceA));
        assert.equal(
          (await go(`/contas/trocar?t=${ticket.token}`)).status,
          400
        );
      }
      // Removed here: no longer unlocked, should it come back.
      assert.deepEqual((await findDevice(deviceA))?.unlocked, [901]);
      await links.create(linked!);
      jar = keep;
    });

    await test('troca no app: sem fórum, só conta desbloqueada e confirmada', async () => {
      const { getProvenForumUser } = await import('../services/auth.service');
      const keep = jar;
      jar = { vault_device: deviceA };
      prove(901);
      const to = (id: number) =>
        call(
          appSwitch.POST(
            request('/api/accounts/switch', 'POST', { target: String(id) })
          )
        );
      const replace = (password: string) =>
        call(
          account.PATCH(
            request('/api/accounts/902', 'PATCH', { password }),
            params(902)
          )
        );
      const secret = (await links
        .findOne({ forumUserId: 902 })
        .select('+secret')
        .lean<Doc>())!.secret;

      assert.equal((await to(902)).body.error, 'conta_bloqueada');
      assert.equal((await unlock(902, 'senha-"beta"')).status, 200);
      assert.equal((await to(902)).body.error, 'conta_sem_acesso');
      const user = await FakeUser.create({
        username: names[902],
        forumUserId: 902,
        provider: 'forum',
      });
      assert.equal((await to(903)).status, 404);

      // Replaced from another account: unlocked, but proves nothing.
      assert.equal((await replace('lixo')).status, 200);
      assert.equal((await to(902)).body.error, 'conta_nao_confirmada');
      assert.equal(await getProvenForumUser(), 901);

      // Replaced by the account itself: trusted again.
      prove(902);
      assert.equal((await replace('nova')).status, 200);
      prove(901);
      assert.equal((await to(902)).status, 200);
      assert.equal(await getProvenForumUser(), 902);

      await links.updateOne({ forumUserId: 902 }, { $set: { secret } });
      await FakeUser.deleteOne({ _id: user._id });
      await tickets.deleteMany({ kind: { $in: ['hit', 'switch'] } });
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
      const here = await findDevice(deviceA);
      const mine = await issueDevice(here!.groupId, [901]);
      const keep = jar;
      jar = { vault_device: mine };
      await call(deviceRoute.DELETE(request('/api/accounts/device', 'DELETE')));
      assert.equal(jar.vault_device, undefined);
      assert.equal(await findDevice(mine), null);
      assert.ok(await findDevice(deviceA));
      jar = keep;
    });

    await test('B em outro grupo: recusa até pedir a remoção', async () => {
      const deviceAlfa = deviceA;
      jar = {};
      prove(903);
      await signup('gama@example.test', 'senha-gama');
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
      await enter(authoriseStep, 'senha-gama', 'gama@example.test');
      const res = await call(
        accounts.DELETE(request('/api/accounts', 'DELETE'))
      );
      assert.equal(res.status, 200);
      assert.equal(await links.countDocuments(), 0);
      assert.equal(await devices.countDocuments(), 0);
      assert.equal(jar.vault_device, undefined);
    });
    await test('grupo sem e-mail: não troca nem salva até confirmar', async () => {
      jar = {};
      prove(901);
      await signup('velho@example.test', 'senha-alfa');
      await emails.deleteMany({});
      const list = await call(accounts.GET(request('/api/accounts')));
      assert.equal(list.body.email, null);
      const add = await call(
        pending.POST(
          request('/api/accounts/pending', 'POST', {
            username: names[902],
            password: 'x',
          })
        )
      );
      assert.equal(add.body.error, 'email_pendente');
      const patch = await call(
        account.PATCH(
          request('/api/accounts/901', 'PATCH', { password: 'x' }),
          params(901)
        )
      );
      assert.equal(patch.body.error, 'email_pendente');
      embedSession(901);
      const framed = await call(embed.GET(request('/api/embed/accounts')));
      assert.equal(framed.body.state, 'email');
      // A new browser gets in by password alone, but can do nothing yet.
      const keep = jar.vault_device;
      delete jar.vault_device;
      await skipLimits();
      assert.equal(
        (await authoriseStep({ password: 'senha-alfa' })).status,
        200
      );
      assert.ok(jar.vault_device && jar.vault_device !== keep);

      const sent = await askEmail('velho@example.test');
      const done = await call(
        emailConfirm.POST(
          request('/api/accounts/email/confirm', 'POST', {
            challenge: sent.body.challenge,
            code: codeFor('velho@example.test'),
          })
        )
      );
      assert.equal(done.status, 200);
      const after = await call(accounts.GET(request('/api/accounts')));
      assert.equal(after.body.email, 've***@ex***.test');
    });

    await test('trocar o e-mail: código do antigo e do novo', async () => {
      const sent = await askEmail('novo@example.test');
      assert.equal(sent.body.current, 've***@ex***.test');
      const current = codeFor('velho@example.test');
      const next = codeFor('novo@example.test');
      const confirmWith = (body: Doc) =>
        call(
          emailConfirm.POST(
            request('/api/accounts/email/confirm', 'POST', {
              challenge: sent.body.challenge,
              ...body,
            })
          )
        );
      const onlyNew = await confirmWith({ code: next });
      assert.equal(onlyNew.status, 400);
      const wrong = await confirmWith({
        code: next,
        currentCode: wrongCode(current),
      });
      assert.equal(wrong.body.error, 'codigo_incorreto');
      outbox.length = 0;
      const ok = await confirmWith({ code: next, currentCode: current });
      assert.equal(ok.status, 200);
      assert.equal(outbox.length, 1);
      assert.equal(outbox[0].to, 'velho@example.test');
    });

    await test('aviso: falha no envio não quebra a ação', async () => {
      mailDown = true;
      const patch = await call(
        account.PATCH(
          request('/api/accounts/901', 'PATCH', { password: 'senha-alfa' }),
          params(901)
        )
      );
      mailDown = false;
      assert.equal(patch.status, 200);
    });

    await test('"Não fui eu": só o POST revoga, uma vez, sem login', async () => {
      const { findDevice, issueDevice, mintSwitch, groupOf } =
        await import('../services/accountVault.service');
      await skipLimits();
      outbox.length = 0;
      await call(
        account.PATCH(
          request('/api/accounts/901', 'PATCH', { password: 'senha-alfa' }),
          params(901)
        )
      );
      const link = outbox[0].text.match(
        /https:\/\/app\.test\/contas\/desconectar\?t=([\w-]{43})/
      )!;
      const token = link[1];
      assert.ok(!JSON.stringify(await tickets.find().lean()).includes(token));
      const here = await findDevice(jar.vault_device);
      const framed = await issueDevice(here!.groupId, [901]);
      await mintSwitch(here!.groupId, 901);
      await askEmail('outro@example.test');

      const view = await revoke.GET(
        request(`/contas/desconectar?t=${token}`, 'GET')
      );
      const html = await view.text();
      assert.ok(html.includes('<form method="post"'));
      assert.ok(!html.includes(names[901]) && !html.includes('@'));
      assert.ok(await findDevice(framed));

      const submit = async (origin: string) => {
        const res = await revoke.POST(
          new NextRequest(`${ORIGIN}/contas/desconectar`, {
            method: 'POST',
            headers: {
              origin,
              'content-type': 'application/x-www-form-urlencoded',
            },
            body: `t=${token}`,
          })
        );
        return res.status;
      };
      assert.equal(await submit('http://evil.test'), 403);
      assert.ok(await findDevice(framed));
      // Works with the vault switched off.
      const key = process.env.FORUM_VAULT_KEY;
      delete process.env.FORUM_VAULT_KEY;
      jar = {};
      assert.equal(await submit(ORIGIN), 200);
      process.env.FORUM_VAULT_KEY = key;
      const groupId = (await groupOf(901))!;
      assert.equal(await devices.countDocuments({ groupId }), 0);
      assert.equal(
        await tickets.countDocuments({
          groupId,
          kind: { $in: ['switch', 'pending', 'code'] },
        }),
        0
      );
      assert.equal(await links.countDocuments({ groupId }), 1);
      assert.equal(await submit(ORIGIN), 400);

      await tickets.updateMany(
        { kind: 'revoke' },
        {
          $unset: { usedAt: 1 },
          $set: { expiresAt: new Date(Date.now() - 1000) },
        }
      );
      assert.equal(await submit(ORIGIN), 400);
    });

    await test('contas vinculadas: só admin recebe, e sem segredo', async () => {
      const { getLinkedAccountGroups } =
        await import('../services/linkedAccounts.service');
      const { NOTICE, seeded } = await seedLinked();
      for (const role of ['viewer', 'narrator', 'editor']) {
        signIn(role);
        assert.equal(await getLinkedAccountGroups(), null, role);
      }
      jar = {};
      assert.equal(await getLinkedAccountGroups(), null);
      // The role comes from the database, not from the token.
      signIn('viewer', 'admin');
      assert.equal(await getLinkedAccountGroups(), null);

      signIn('admin');
      const groups = (await getLinkedAccountGroups())!;
      assert.equal(groups.length, 1, 'uma conta sozinha não é vínculo');
      assert.deepEqual(
        groups[0].accounts.map((a) => a.forumUserId),
        [901, 902]
      );
      for (const account of groups[0].accounts) {
        assert.deepEqual(Object.keys(account).sort(), [
          'avatarUrl',
          'forumUserId',
          'hasPassword',
          'lastUsedAt',
          'profileUrl',
          'role',
          'username',
        ]);
        assert.equal(account.hasPassword, true);
      }
      assert.deepEqual(Object.keys(groups[0]), ['accounts']);
      const payload = JSON.stringify(groups);
      for (const secret of [...seeded, NOTICE, '@', 'secret', 'groupId']) {
        assert.ok(!payload.includes(secret), secret);
      }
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
