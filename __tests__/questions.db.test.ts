/**
 * Dúvidas (API, serviço e importação) contra o banco REAL, mas só em coleções
 * temporárias (`zz_test_questions` e `zz_test_questions_users`): os modelos de
 * dúvida e de USUÁRIO são registrados sobre elas antes de importar as rotas e a
 * sessão é simulada. Nada das coleções de verdade é lido ou gravado.
 * Roda com `ALLOW_DB_TESTS=1 npm run test:questions:db`; sem a variável, recusa.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Module from 'node:module';
import { NextRequest } from 'next/server';
import mongoose, { type Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}
delete process.env.QUESTIONS_ALLOWED_USERS;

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

let currentToken: string | null = null;
let FakeUser: Model<Doc>;
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  if (request === 'next/headers') {
    return {
      cookies: async () => ({
        get: () => (currentToken ? { value: currentToken } : undefined),
      }),
    };
  }
  if (/db\/users\/users$/.test(request)) {
    return { __esModule: true, default: FakeUser };
  }
  return originalLoad.call(this, request, ...rest);
};

async function main() {
  await connectDB();
  const { QuestionSchema } = await import('../db/questions/schema');
  const { default: UserSchema } = await import('../db/users/schema');
  const conn = mongoose.connection;
  const questions = conn.model(
    'Question',
    QuestionSchema,
    'zz_test_questions'
  ) as unknown as Model<Doc>;
  FakeUser = conn.model(
    'ZzTestUser',
    UserSchema,
    'zz_test_questions_users'
  ) as unknown as Model<Doc>;
  for (const m of [questions, FakeUser]) {
    assert.ok(m.collection.name.startsWith('zz_test_questions'));
  }
  assert.equal(
    (await import('../db/questions/questions')).default.collection.name,
    'zz_test_questions'
  );

  const { signToken } = await import('../services/auth.service');
  const service = await import('../services/question.service');
  const listRoute = await import('../app/api/questions/route');
  const itemRoute = await import('../app/api/questions/[key]/route');

  const wipe = async () => {
    await questions.deleteMany({});
    await FakeUser.deleteMany({});
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void wipe().finally(() => process.exit(1)));
  }
  await wipe();
  await questions.init();

  const token = (username: string) =>
    signToken({ username, role: 'admin', provider: 'local' });
  await FakeUser.create([
    { username: 'jaete', role: 'admin' },
    { username: 'Nocturne', role: 'admin' },
    { username: 'zz_other_admin', role: 'admin' },
    { username: 'zz_viewer', role: 'viewer' },
  ]);
  const as = {
    anon: null,
    viewer: token('zz_viewer'),
    other: token('zz_other_admin'),
    jaete: token('jaete'),
    nocturne: token('Nocturne'),
  };
  type Who = keyof typeof as;

  const source = JSON.parse(
    readFileSync('__tests__/fixtures/questions/source-mini.json', 'utf8')
  );
  const KEY = 'talentos--primeira';
  const ctx = (key: string) => ({ params: Promise.resolve({ key }) });

  const get = async (who: Who, key?: string) => {
    currentToken = as[who];
    const url = 'http://localhost/api/questions';
    const res = key
      ? await itemRoute.GET(new NextRequest(`${url}/${key}`), ctx(key))
      : await listRoute.GET(new NextRequest(url));
    return { status: res.status, body: (await res.json()) as Doc };
  };
  const patch = async (
    who: Who,
    body: unknown,
    { origin = 'http://localhost', key = KEY } = {}
  ) => {
    currentToken = as[who];
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (origin) headers.origin = origin;
    const res = await itemRoute.PATCH(
      new NextRequest(`http://localhost/api/questions/${key}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(body),
      }),
      ctx(key)
    );
    return { status: res.status, body: (await res.json()) as Doc };
  };
  const row = () => questions.findOne({ key: KEY }).lean<Doc>();

  try {
    await test('a fonte entra: 3 novas, todas abertas', async () => {
      const report = await service.upsertQuestionsFromSource(source, {
        apply: true,
      });
      assert.equal(report.added.length, 3);
      const all = await questions.find({}).lean<Doc[]>();
      assert.ok(all.every((q) => q.status === 'open' && q.rev === 0));
      assert.equal(
        (all.find((q) => q.key === 'cavaleiro--terceira') as Doc).classSlug,
        'cavaleiro-das-trevas'
      );
    });

    await test('GET sem cookie dá 401', async () => {
      assert.equal((await get('anon')).status, 401);
      assert.equal((await get('anon', KEY)).status, 401);
    });
    await test('visitante dá 403', async () => {
      assert.equal((await get('viewer')).status, 403);
      assert.equal((await get('viewer', KEY)).status, 403);
    });
    await test('admin fora da lista dá 403', async () => {
      assert.equal((await get('other')).status, 403);
      assert.equal((await get('other', KEY)).status, 403);
    });
    await test('jaete lê a lista (sem histórico) e uma dúvida', async () => {
      const list = await get('jaete');
      assert.equal(list.status, 200);
      const items = list.body.questions as Doc[];
      assert.equal(items.length, 3);
      assert.ok(items.every((q) => !('history' in q)));
      const one = await get('jaete', KEY);
      assert.equal(one.status, 200);
      assert.ok('history' in (one.body.question as Doc));
      assert.equal((await get('jaete', 'nao-existe')).status, 404);
    });
    await test('filtro por status na lista', async () => {
      currentToken = as.jaete;
      const res = await listRoute.GET(
        new NextRequest('http://localhost/api/questions?status=answered')
      );
      assert.equal(((await res.json()).questions as Doc[]).length, 0);
    });

    await test('PATCH sem Origin ou de origem estranha dá 403', async () => {
      const none = await patch(
        'nocturne',
        { answer: 'x', rev: 0 },
        { origin: '' }
      );
      assert.equal(none.status, 403);
      const evil = await patch(
        'nocturne',
        { answer: 'x', rev: 0 },
        { origin: 'https://evil.example' }
      );
      assert.equal(evil.status, 403);
      assert.equal((await row())?.answer, '');
    });
    await test('PATCH sem acesso dá 401/403', async () => {
      assert.equal((await patch('anon', { answer: 'x', rev: 0 })).status, 401);
      assert.equal(
        (await patch('viewer', { answer: 'x', rev: 0 })).status,
        403
      );
      assert.equal((await patch('other', { answer: 'x', rev: 0 })).status, 403);
    });

    await test('Nocturne salva a resposta', async () => {
      const res = await patch('nocturne', { answer: '  Sim.  ', rev: 0 });
      assert.equal(res.status, 200);
      const q = res.body.question as Doc;
      assert.equal(q.status, 'answered');
      assert.equal(q.answer, 'Sim.');
      assert.equal(q.answeredBy, 'Nocturne');
      assert.equal(q.rev, 1);
      const history = q.history as Doc[];
      assert.equal(history.length, 1);
      assert.equal(history[0].action, 'answer');
      assert.equal(history[0].via, 'web');
    });

    await test('rev velho dá 409 com a versão atual', async () => {
      const res = await patch('jaete', { answer: 'Outra', rev: 0 });
      assert.equal(res.status, 409);
      assert.equal((res.body.current as Doc).answer, 'Sim.');
      assert.equal((await row())?.answer, 'Sim.');
    });

    await test('transição inválida dá 422', async () => {
      const res = await patch(
        'jaete',
        { status: 'applied', rev: 0 },
        { key: 'talentos--segunda' }
      );
      assert.equal(res.status, 422);
      const none = await patch('jaete', {
        answer: '',
        status: 'answered',
        rev: 1,
      });
      assert.equal(none.status, 422);
    });

    await test('entradas inválidas dão 400', async () => {
      assert.equal(
        (await patch('jaete', { answer: 'x'.repeat(4001), rev: 1 })).status,
        400
      );
      assert.equal((await patch('jaete', { answer: 5, rev: 1 })).status, 400);
      assert.equal(
        (await patch('jaete', { status: 'xx', rev: 1 })).status,
        400
      );
      assert.equal((await patch('jaete', { answer: 'x' })).status, 400);
      assert.equal((await patch('jaete', [1])).status, 400);
    });

    await test('campos extras são ignorados', async () => {
      const before = await row();
      const res = await patch('jaete', {
        status: 'applied',
        rev: 1,
        title: 'Hackeado',
        body: [],
        $set: { title: 'x' },
        'a.b': 1,
        key: 'outra',
      });
      assert.equal(res.status, 200);
      const after = await row();
      assert.equal(after?.title, before?.title);
      assert.deepEqual(after?.body, before?.body);
      assert.equal(after?.key, KEY);
      assert.equal(after?.status, 'applied');
      assert.equal(after?.appliedBy, 'jaete');
      assert.equal(after?.rev, 2);
    });

    await test('editar a resposta de uma aplicada volta para respondida', async () => {
      const res = await patch('nocturne', { answer: 'Não.', rev: 2 });
      assert.equal(res.status, 200);
      const q = (await row()) as Doc;
      assert.equal(q.status, 'answered');
      assert.equal(q.appliedBy, undefined);
      const last = (q.history as Doc[]).at(-1) as Doc;
      assert.equal(last.answerBefore, 'Sim.');
    });

    await test('o histórico guarda só as últimas 50', async () => {
      let rev = 3;
      for (let i = 0; i < 55; i += 1) {
        const res = await patch('jaete', { answer: `r${i}`, rev });
        assert.equal(res.status, 200);
        rev += 1;
      }
      assert.equal(((await row())?.history as Doc[]).length, 50);
    });

    await test('seed de novo: 0 novos, 0 alterados', async () => {
      const report = await service.upsertQuestionsFromSource(source, {
        apply: true,
      });
      assert.equal(report.added.length, 0);
      assert.equal(report.changed.length, 0);
      assert.equal(report.unchanged, 3);
    });

    await test('seed com conteúdo alterado preserva resposta e status', async () => {
      const before = await row();
      const edited = structuredClone(source);
      edited.questions[0].title = 'Primeira (editada)';
      const dry = await service.upsertQuestionsFromSource(edited, {
        apply: false,
      });
      assert.deepEqual(dry.changed, [{ key: KEY, hadAnswer: true }]);
      assert.equal((await row())?.title, 'Primeira');
      await service.upsertQuestionsFromSource(edited, { apply: true });
      const after = await row();
      assert.equal(after?.title, 'Primeira (editada)');
      assert.equal(after?.answer, before?.answer);
      assert.equal(after?.status, before?.status);
      assert.equal(after?.answeredBy, before?.answeredBy);
      assert.equal(after?.rev, (before?.rev as number) + 1);
      assert.equal(((after?.history as Doc[]).at(-1) as Doc).action, 'content');
    });

    await test('seed rejeita corpo com marcação proibida', async () => {
      const bad = structuredClone(source);
      bad.questions[1].bodyHtml = '<script>x</script>';
      await assert.rejects(
        service.upsertQuestionsFromSource(bad, { apply: true }),
        /talentos--segunda/
      );
    });

    await test('seed sem uma chave não apaga; com --archive-missing arquiva', async () => {
      const smaller = structuredClone(source);
      smaller.questions = smaller.questions.slice(0, 2);
      const keep = await service.upsertQuestionsFromSource(smaller, {
        apply: true,
      });
      assert.deepEqual(keep.missing, ['cavaleiro--terceira']);
      assert.deepEqual(keep.archived, []);
      assert.equal(await questions.countDocuments({}), 3);
      assert.equal(
        (await questions.findOne({ key: 'cavaleiro--terceira' }))?.get(
          'archived'
        ),
        false
      );
      const arch = await service.upsertQuestionsFromSource(smaller, {
        apply: true,
        archiveMissing: true,
      });
      assert.deepEqual(arch.archived, ['cavaleiro--terceira']);
      assert.equal(await questions.countDocuments({}), 3);
      assert.equal((await get('jaete')).body.questions instanceof Array, true);
      assert.equal(((await get('jaete')).body.questions as Doc[]).length, 2);
      assert.equal((await get('jaete', 'cavaleiro--terceira')).status, 404);
      assert.equal(
        (
          await patch(
            'jaete',
            { answer: 'x', rev: 1 },
            { key: 'cavaleiro--terceira' }
          )
        ).status,
        404
      );
    });

    await test('markQuestionApplied recusa aberta e aceita respondida', async () => {
      await assert.rejects(
        service.markQuestionApplied('talentos--segunda', {
          actor: { username: 'claude' },
        }),
        /respondida/
      );
      await service.updateQuestion(
        'talentos--segunda',
        { answer: 'ok' },
        { username: 'jaete' },
        null,
        'cli'
      );
      const applied = await service.markQuestionApplied('talentos--segunda', {
        actor: { username: 'claude' },
        note: 'commit abc123',
      });
      assert.equal(applied.status, 'applied');
      assert.equal(applied.appliedBy, 'claude');
      const last = (
        (await questions.findOne({ key: 'talentos--segunda' }).lean<Doc>())
          ?.history as Doc[]
      ).at(-1) as Doc;
      assert.equal(last.via, 'cli');
      assert.equal(last.note, 'commit abc123');
      const undone = await service.markQuestionApplied('talentos--segunda', {
        actor: { username: 'claude' },
        undo: true,
      });
      assert.equal(undone.status, 'answered');
      await assert.rejects(
        service.markQuestionApplied('talentos--segunda', {
          actor: { username: 'claude' },
          undo: true,
        })
      );
    });
  } finally {
    await wipe();
    patchable._load = originalLoad;
    await disconnectDB();
  }
  console.log(`\n${passed} testes passaram.`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
