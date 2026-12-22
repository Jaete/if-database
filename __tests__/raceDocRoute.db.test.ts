/**
 * Routes POST /api/races/import/doc and POST /api/races/[slug]/art against the
 * real database, but only races/sheets with the `zz-teste-doc-route` slug and a
 * FAKE users collection (`zz_test_docroute_users`); the session is simulated.
 * Run with `ALLOW_DB_TESTS=1 npm run test:race-doc:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';
import mongoose, { type Model } from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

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

const SLUG = 'zz-teste-doc-route';
const MARKDOWN = fs
  .readFileSync(
    path.join(__dirname, 'fixtures', 'raceDoc', 'valido.md'),
    'utf8'
  )
  .replaceAll('Tessarins', 'Zz Teste Doc Route');

async function main() {
  await connectDB();
  const { default: UserSchema } = await import('../db/users/schema');
  FakeUser = mongoose.connection.model(
    'ZzDocRouteUser',
    UserSchema,
    'zz_test_docroute_users'
  ) as unknown as Model<Doc>;
  assert.ok(FakeUser.collection.name.startsWith('zz_test_docroute_'));
  const { default: RaceModel } = await import('../db/races/races');
  const { signToken } = await import('../services/auth.service');
  const docRoute = await import('../app/api/races/import/doc/route');
  const artRoute = await import('../app/api/races/[slug]/art/route');

  const wipe = async () => {
    await FakeUser.deleteMany({});
    await RaceModel.deleteMany({ slug: SLUG });
  };
  await wipe();
  await FakeUser.init();
  await FakeUser.create([
    { username: 'zz_editor', role: 'editor' },
    { username: 'zz_viewer', role: 'viewer' },
  ]);
  const as = {
    anon: null,
    viewer: signToken({
      username: 'zz_viewer',
      role: 'viewer',
      provider: 'local',
    }),
    editor: signToken({
      username: 'zz_editor',
      role: 'editor',
      provider: 'local',
    }),
  };

  let passed = 0;
  const test = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      passed += 1;
      console.log(`  ok  ${name}`);
    } catch (error) {
      console.error(`FAIL  ${name}\n`, error);
      process.exitCode = 1;
    }
  };

  const post = async (
    handler: (req: Request, ctx?: never) => Promise<Response>,
    url: string,
    who: keyof typeof as,
    body: unknown,
    options: { origin?: string | null; raw?: string } = {}
  ) => {
    currentToken = as[who];
    const headers: Record<string, string> = {
      'content-type': 'application/json',
    };
    if (options.origin !== null) {
      headers.origin = options.origin ?? 'http://localhost';
    }
    const response = await handler(
      new Request(url, {
        method: 'POST',
        headers,
        body: options.raw ?? JSON.stringify(body),
      })
    );
    return { status: response.status, body: (await response.json()) as Doc };
  };
  const callDoc = (
    who: keyof typeof as,
    body: unknown,
    options?: { origin?: string | null; raw?: string }
  ) =>
    post(
      docRoute.POST as never,
      'http://localhost/api/races/import/doc',
      who,
      body,
      options
    );
  const callArt = (who: keyof typeof as, body: unknown) =>
    post(
      ((req: Request) =>
        artRoute.POST(req, {
          params: Promise.resolve({ slug: SLUG }),
        })) as never,
      `http://localhost/api/races/${SLUG}/art`,
      who,
      body
    );

  try {
    await test('guards: origin 403, anonymous 401, viewer 403', async () => {
      const body = { markdown: MARKDOWN, dryRun: true };
      assert.equal(
        (await callDoc('editor', body, { origin: null })).status,
        403
      );
      assert.equal(
        (await callDoc('editor', body, { origin: 'http://evil.example' }))
          .status,
        403
      );
      assert.equal((await callDoc('anon', body)).status, 401);
      assert.equal((await callDoc('viewer', body)).status, 403);
      assert.equal(
        (await callArt('anon', { where: 'race', url: 'x' })).status,
        401
      );
      assert.equal(
        (await callArt('viewer', { where: 'race', url: 'x' })).status,
        403
      );
    });

    await test('bad body 400; huge body 413', async () => {
      assert.equal(
        (await callDoc('editor', null, { raw: '{nope' })).status,
        400
      );
      assert.equal((await callDoc('editor', null, { raw: '[]' })).status, 400);
      assert.equal((await callDoc('editor', {})).status, 400);
      const huge = await callDoc('editor', null, {
        raw: `{"markdown":"${'x'.repeat(2 * 1024 * 1024)}"}`,
      });
      assert.equal(huge.status, 413);
    });

    await test('dry run previews without writing', async () => {
      const res = await callDoc('editor', { markdown: MARKDOWN, dryRun: true });
      assert.equal(res.status, 200);
      assert.equal((res.body.data as Doc).slug, SLUG);
      assert.equal(res.body.conflict, null);
      assert.equal(await RaceModel.exists({ slug: SLUG }), null);
    });

    await test('apply: needs mode and slug (400), creates (201), repeats 409', async () => {
      assert.equal(
        (await callDoc('editor', { markdown: MARKDOWN })).status,
        400
      );
      assert.equal(
        (await callDoc('editor', { markdown: MARKDOWN, mode: 'create' }))
          .status,
        400
      );
      const body = { markdown: MARKDOWN, mode: 'create', expectedSlug: SLUG };
      const created = await callDoc('editor', body);
      assert.equal(created.status, 201);
      assert.equal(created.body.created, true);
      assert.ok(Array.isArray(created.body.pendingImages));
      const again = await callDoc('editor', body);
      assert.equal(again.status, 409);
      assert.equal(again.body.reason, 'exists');
      assert.match(String(again.body.error), /Substituir/);
    });

    await test('replace of a forum race: confirmation flag is required', async () => {
      await RaceModel.updateOne({ slug: SLUG }, { $set: { managed: false } });
      const preview = await callDoc('editor', {
        markdown: MARKDOWN,
        dryRun: true,
      });
      const conflict = preview.body.conflict as Doc;
      assert.equal(conflict.managed, false);
      assert.ok(conflict.review);
      const body = {
        markdown: MARKDOWN,
        mode: 'replace',
        expectedSlug: SLUG,
        expectedUpdatedAt: conflict.updatedAt,
      };
      const refused = await callDoc('editor', body);
      assert.equal(refused.status, 409);
      assert.equal(refused.body.reason, 'needs-confirmation');
      const done = await callDoc('editor', {
        ...body,
        confirmForumConversion: true,
      });
      assert.equal(done.status, 200);
      assert.equal(
        (await RaceModel.findOne({ slug: SLUG }).lean())?.managed,
        true
      );
    });

    await test('apply refuses a document with errors (422)', async () => {
      const res = await callDoc('editor', {
        markdown: '# nada',
        mode: 'create',
        expectedSlug: SLUG,
      });
      assert.equal(res.status, 422);
      assert.ok(Array.isArray(res.body.issues));
    });

    await test('art route: validates where/url (400)', async () => {
      assert.equal(
        (await callArt('editor', { where: 'x', url: 'y' })).status,
        400
      );
      assert.equal(
        (
          await callArt('editor', {
            where: 'race',
            url: 'https://exemplo.test/a.png',
          })
        ).status,
        400
      );
    });
  } finally {
    await wipe();
    await disconnectDB();
  }
  console.log(`\n${passed} passed`);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
