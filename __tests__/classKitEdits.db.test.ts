/**
 * On-screen edits of 2.0 classes against the real database, but only the
 * throwaway `test-kit-<random>` classes and images, deleted at the end.
 * The session is mocked: no token is created. The import runs on a made-up kit,
 * with its backups in a temporary directory.
 * Run with `ALLOW_DB_TESTS=1 npm run test:class-kit-edits:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import Module from 'node:module';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { connectDB, disconnectDB } from '../lib/db';
import { bordado } from './helpers/testKit';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

type Doc = Record<string, unknown>;

const RUN = randomBytes(4).toString('hex');
const SLUG = `test-kit-${RUN}`;
const NAME = `Test Kit ${RUN}`;
const OLD_SLUG = `test-kit-old-${RUN}`;
const OLD_NAME = `Test Kit Old ${RUN}`;
let topicName = NAME;

let session: { username: string; role: string } | null = null;
type Loader = (this: unknown, request: string, ...rest: unknown[]) => unknown;
const patchable = Module as unknown as { _load: Loader };
const originalLoad = patchable._load;
patchable._load = function (request: string, ...rest: unknown[]) {
  if (/auth\.service$/.test(request)) {
    return {
      __esModule: true,
      getAuthorizedSession: async () => session,
    };
  }
  // Loads auth with a dynamic import, which this hook does not see.
  if (/classViewer$/.test(request)) {
    return {
      __esModule: true,
      isClassStaff: async () =>
        ['admin', 'editor'].includes(session?.role ?? ''),
    };
  }
  // The forum import, without the forum.
  if (/forumSheet\.service$/.test(request)) {
    return {
      __esModule: true,
      ForumSheetError: class extends Error {},
      parseTopicUrl: (url: string) => url,
      fetchTopicHtml: async () => `<title>${topicName}</title>`,
    };
  }
  if (/classTopic\.service$/.test(request)) {
    return {
      __esModule: true,
      parseClassTopic: (_html: string, name: string) => ({
        name,
        levels: [{ level: 1 }],
        warnings: [],
      }),
    };
  }
  return originalLoad.call(this, request, ...rest);
};

async function main() {
  await connectDB();
  const { default: ClassModel } = await import('../db/classes/classes');
  const { importClassKit, restoreClass } =
    await import('../services/classImport.service');
  const { default: ImageModel } = await import('../db/images/images');
  const { createImage, deleteUnreferencedImages } =
    await import('../services/image.service');
  const { planKitPublish } = await import('../lib/classKitEdits/publish');
  const kitRoute = await import('../app/api/classes/[slug]/kit/route');
  const classRoute = await import('../app/api/classes/[slug]/route');
  const { importClassTopic } = await import('../services/class.service');

  const images: string[] = [];
  const upload = async (red: number) => {
    const input = await sharp({
      create: {
        width: 8,
        height: 8,
        channels: 3,
        background: { r: red, g: 0, b: 0 },
      },
    })
      .png()
      .toBuffer();
    const { id } = await createImage(input, `test-kit-${RUN}`);
    images.push(id);
    return { id, url: `/api/images/${id}` };
  };
  const imageExists = async (id: string) =>
    !!(await ImageModel.exists({ _id: id }));

  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'test-kit-'));
  /** Runs `action` and returns what it printed. */
  const printed = async (action: () => Promise<unknown>) => {
    const lines: string[] = [];
    const log = console.log;
    console.log = (...args: unknown[]) => void lines.push(args.join(' '));
    try {
      await action();
    } finally {
      console.log = log;
    }
    return lines.join('\n');
  };

  const cleanup = async () => {
    fs.rmSync(temp, { recursive: true, force: true });
    await ClassModel.deleteMany({
      slug: { $in: [SLUG, OLD_SLUG, `${SLUG}-posturas`] },
    });
    await ImageModel.deleteMany({ _id: { $in: images } });
  };
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.on(signal, () => void cleanup().finally(() => process.exit(130)));
  }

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

  const admin = { username: `adm-${RUN}`, role: 'admin' };
  const patch = async (
    body: unknown,
    options: { origin?: string; slug?: string } = {}
  ) => {
    const slug = options.slug ?? SLUG;
    const response = await kitRoute.PATCH(
      new Request(`http://localhost/api/classes/${slug}/kit`, {
        method: 'PATCH',
        headers: {
          'content-type': 'application/json',
          origin: options.origin ?? 'http://localhost',
        },
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ slug }) }
    );
    return { status: response.status, body: await response.json() };
  };
  const set = async (target: string, field: string, value: string) => {
    const res = await patch({ action: 'set', target, field, value });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  const revert = async (target: string, field: string) => {
    const res = await patch({ action: 'revert', target, field });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    return res.body;
  };
  const read = () =>
    ClassModel.findOne({ slug: SLUG })
      .select('+kitBase +kitEdits')
      .lean<Doc & { kit: ReturnType<typeof bordado>; kitEdits?: Doc[] }>();

  try {
    const cover = await upload(10);
    const draftKit = bordado(SLUG, NAME, {
      url: cover.url,
      imageId: cover.id,
    });
    const { fields } = planKitPublish(draftKit);
    await ClassModel.create({
      ...fields,
      slug: SLUG,
      selectable: false,
      aliases: [],
    });
    await ClassModel.create({
      name: OLD_NAME,
      slug: OLD_SLUG,
    });
    await test('narrator, member, visitor and other origins get 403', async () => {
      const body = {
        action: 'set',
        target: 'class',
        field: 'identity',
        value: 'x',
      };
      for (const role of ['narrator', 'viewer', null]) {
        session = role ? { username: `u-${RUN}`, role } : null;
        assert.equal((await patch(body)).status, 403, String(role));
      }
      session = admin;
      assert.equal(
        (await patch(body, { origin: 'http://evil.example' })).status,
        403
      );
      assert.equal((await read())?.kitEdits, undefined);
    });
    session = admin;

    await test('refusals: forbidden field, edition 1, unknown class', async () => {
      const body = { action: 'set', target: 'class', value: 'x' };
      assert.equal((await patch({ ...body, field: 'slug' })).status, 400);
      assert.equal(
        (await patch({ ...body, field: 'identity' }, { slug: OLD_SLUG }))
          .status,
        409
      );
      assert.equal(
        (await patch({ ...body, field: 'identity' }, { slug: `${SLUG}-x` }))
          .status,
        404
      );
      assert.equal((await patch({ action: 'nope' })).status, 400);
    });

    await test('a set writes kit, card fields and the trail; revert removes it', async () => {
      const view = await set('class', 'identity', 'da tela. resto.');
      assert.equal(view.header.tagline, 'da tela. resto.');
      assert.equal(view.staff.edits[0].by, admin.username);
      assert.equal(view.staff.edits[0].documentValue, 'borda. Sempre.');
      let doc = await read();
      assert.equal(doc?.shortDescription, 'Da tela.');
      assert.equal(doc?.kitRev, 1);
      assert.ok(doc?.kitBase);

      await revert('class', 'identity');
      doc = await read();
      assert.equal(doc?.shortDescription, 'Borda.');
      assert.equal(doc?.kit.identity, 'borda. Sempre.');
      assert.equal(doc?.kitRev, 2);
      assert.ok(!doc || (!('kitBase' in doc) && !('kitEdits' in doc)));
    });

    await test('concurrent edits all land', async () => {
      const results = await Promise.all([
        patch({
          action: 'set',
          target: 'class',
          field: 'weapons',
          value: 'Linhas',
        }),
        patch({
          action: 'set',
          target: 'power:ponto',
          field: 'summary',
          value: 'Curto.',
        }),
        patch({
          action: 'set',
          target: 'power:casa',
          field: 'name',
          value: 'Ponto Casa',
        }),
        patch({
          action: 'set',
          target: 'archetype:tecelao',
          field: 'tagline',
          value: 'Fio.',
        }),
      ]);
      assert.deepEqual(
        results.map((r) => r.status),
        [200, 200, 200, 200]
      );
      const doc = await read();
      assert.equal(doc?.kitEdits?.length, 4);
      assert.equal(
        doc?.kit.progression[0].baseAbilities,
        'Ponto Casa; Nome nó'
      );
      assert.equal(
        (doc?.proficiencies as { weapons: string }).weapons,
        'Linhas'
      );
    });

    await test('text the sheet reads and names are guarded', async () => {
      const before = await read();
      const refused = async (
        target: string,
        field: string,
        value: string,
        pattern: RegExp
      ) => {
        const res = await patch({ action: 'set', target, field, value });
        assert.equal(res.status, 400, JSON.stringify(res.body));
        assert.match(res.body.error, pattern);
      };
      await refused(
        'power:ponto',
        'description',
        'Escolha uma técnica ativa iniciante conhecida. [[tabela:0]]',
        /Não acrescente o trecho/
      );
      await refused('power:casa', 'name', 'A; B', /ponto e vírgula/);
      assert.deepEqual(await read(), before);
    });

    await test('images: the original survives and revert brings it back', async () => {
      const next = await upload(20);
      await set('class', 'image', next.url);
      assert.equal((await read())?.image, next.url);
      assert.ok(await imageExists(cover.id), 'original deleted');
      // Even asked directly: the kit without edits still points at it.
      await deleteUnreferencedImages([cover.id]);
      assert.ok(await imageExists(cover.id));
      await revert('class', 'image');
      assert.equal((await read())?.image, cover.url);
      // A backup of the import may still point at it.
      assert.ok(await imageExists(next.id), 'replaced art deleted');
    });

    await test('card art goes to cardImage and is replaced', async () => {
      const first = await upload(30);
      const second = await upload(40);
      const view = await set('class', 'cardImage', first.url);
      assert.equal(view.staff.cardImage, first.url);
      await set('class', 'cardImage', second.url);
      assert.ok(await imageExists(first.id), 'replaced card art deleted');
      assert.equal((await read())?.cardImage, second.url);
      assert.equal((await read())?.kitEdits?.length, 4);
    });

    await test('generic PUT refuses 2.0 and still edits edition 1', async () => {
      const put = async (slug: string) =>
        classRoute.PUT(
          new Request(`http://localhost/api/classes/${slug}`, {
            method: 'PUT',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ description: 'pelo modal' }),
          }),
          { params: Promise.resolve({ slug }) }
        );
      const refused = await put(SLUG);
      assert.equal(refused.status, 409);
      assert.match((await refused.json()).error, /tela da classe/);
      assert.notEqual((await read())?.description, 'pelo modal');
      assert.equal((await put(OLD_SLUG)).status, 200);
    });

    await test('the class name, a fact row and the die can be edited and reverted', async () => {
      await set('class', 'name', `${NAME} Novo`);
      await set('class', 'hitDie', 'd10');
      const view = await set('info:Salvaguardas', 'value', 'CON');
      assert.equal(view.header.name, `${NAME} Novo`);
      assert.equal(view.header.slug, SLUG);
      const stored = await ClassModel.findOne({ slug: SLUG }).lean<Doc>();
      assert.equal(stored?.name, `${NAME} Novo`);
      assert.equal(stored?.hitDie, 'd10');
      assert.equal((stored?.proficiencies as Doc).savingThrows, 'CON');
      assert.deepEqual([...(stored?.aliases as string[])], [NAME]);
      for (const [target, field] of [
        ['class', 'name'],
        ['class', 'hitDie'],
        ['info:Salvaguardas', 'value'],
      ]) {
        const res = await patch({ action: 'revert', target, field });
        assert.equal(res.status, 200);
      }
      const back = await ClassModel.findOne({ slug: SLUG }).lean<Doc>();
      assert.equal(back?.name, NAME);
      assert.equal(back?.hitDie, 'd8');
      assert.deepEqual([...(back?.aliases as string[])], []);
    });

    await test('a revert cannot leave two stances with one name', async () => {
      const slug = `${SLUG}-posturas`;
      const kit = bordado(slug, `${NAME} Posturas`);
      kit.stances = ['Firme', 'Solta'].map((name) => ({
        id: name.toLowerCase(),
        name,
        summary: 'R.',
        status: 'draft' as const,
        pending: [],
      }));
      await ClassModel.create({
        ...planKitPublish(kit).fields,
        slug,
        selectable: false,
      });
      const send = async (body: object) =>
        patch({ field: 'name', ...body }, { slug });
      for (const [target, value] of [
        ['stance:firme', 'Rocha'],
        ['stance:solta', 'Firme'],
      ]) {
        assert.equal(
          (await send({ action: 'set', target, value })).status,
          200
        );
      }
      const res = await send({ action: 'revert', target: 'stance:firme' });
      assert.equal(res.status, 400, JSON.stringify(res.body));
      assert.match(res.body.error, /Já existe a postura/);
    });

    await test('public reads carry nothing of the trail', async () => {
      // Closed classes are still public once the kit is published.
      session = null;
      const response = await classRoute.GET(new Request('http://localhost/'), {
        params: Promise.resolve({ slug: SLUG }),
      });
      const json = JSON.stringify(await response.json());
      const { getClassView } = await import('../services/classView.service');
      const view = JSON.stringify(await getClassView(SLUG));
      session = admin;
      assert.doesNotMatch(json, /kitBase|kitEdits|kitRev|"kit"/);
      assert.ok(!view.includes(admin.username));
      assert.doesNotMatch(view, /documentValue|"staff"/);
      assert.match(view, /Ponto Casa/);
    });

    await test('a new import keeps the edits', async () => {
      await set('power:no', 'name', 'Laço');
      await set('class', 'identity', 'minha.');
      const nextKit = JSON.parse(JSON.stringify(draftKit)) as typeof draftKit;
      nextKit.powers[0].description = 'Documento novo.';
      nextKit.archetypes[0].quote = 'Fio.';
      nextKit.powers = nextKit.powers.filter((p) => p.id !== 'no');
      nextKit.identity = 'outra. Do documento.';
      const run = (apply: boolean) =>
        printed(() =>
          importClassKit(
            SLUG,
            JSON.parse(JSON.stringify(nextKit)) as typeof nextKit,
            {},
            { apply, backupDir: temp }
          )
        );

      // Changed on the card itself, outside the kit.
      await ClassModel.updateOne(
        { slug: SLUG },
        { $set: { roles: ['controle'], 'proficiencies.tools': 'Agulhas' } }
      );
      const before = await read();
      const dry = await run(false);
      assert.match(dry, /roles: mantido como está na tela/);
      console.log(dry.replace(/^/gm, '      | '));
      assert.match(dry, /class identity .*O DOCUMENTO MUDOU/);
      assert.match(dry, /power:ponto summary .*mantida/);
      assert.match(dry, /archetype:tecelao tagline .*igual ao documento/);
      assert.match(dry, /power:no name .*órfã/);
      assert.deepEqual(await read(), before, 'dry run wrote');

      const applied = await run(true);
      assert.match(applied, /Releitura confere/);
      const doc = await read();
      const card = await ClassModel.findOne({ slug: SLUG }).lean<Doc>();
      assert.deepEqual(card?.roles, ['controle']);
      assert.equal((card?.proficiencies as Doc).tools, 'Agulhas');
      assert.equal(doc?.kit.identity, 'minha.');
      assert.equal(doc?.shortDescription, 'Minha.');
      assert.equal(doc?.kit.powers[0].description, 'Documento novo.');
      assert.equal(doc?.kit.powers[0].summary, 'Curto.');
      assert.equal(doc?.kitRev, (before?.kitRev as number) + 1);
      assert.deepEqual(
        doc?.kitEdits?.map((e) => `${e.target} ${e.field}`).sort(),
        [
          'class identity',
          'class weapons',
          'power:casa name',
          'power:no name',
          'power:ponto summary',
        ]
      );
      assert.ok(await imageExists(cover.id));

      const file = fs
        .readdirSync(temp)
        .find((f) => f.startsWith(`import-${SLUG}-`))!;
      await set('class', 'armor', 'Depois da cópia');
      const restoreFrom = (apply: boolean) =>
        printed(() =>
          restoreClass(SLUG, path.join(temp, file), {
            apply,
            backupDir: temp,
          })
        );
      const restore = await restoreFrom(false);
      assert.match(restore, /A cópia não tem .*class armor/);
      const rev = (await read())?.kitRev as number;
      await restoreFrom(true);
      const restored = await read();
      assert.equal(restored?.kitEdits?.length, 6);
      assert.equal(restored?.kitRev, rev + 1);
    });

    await test('a new class is born closed and keeps its state', async () => {
      await ClassModel.deleteOne({ slug: SLUG });
      const run = async (open: boolean) => {
        let done = false;
        const out = await printed(async () => {
          done = await importClassKit(
            SLUG,
            JSON.parse(JSON.stringify(draftKit)) as typeof draftKit,
            {},
            { apply: true, open, backupDir: temp }
          );
        });
        assert.ok(done, out);
        return ClassModel.findOne({ slug: SLUG }).lean<Doc>();
      };
      assert.equal((await run(false))?.selectable, false);
      assert.equal((await run(false))?.unavailableReason, 'sendo preparada');
      const opened = await run(true);
      assert.equal(opened?.selectable, true);
      assert.equal(opened?.unavailableReason, undefined);
      assert.equal((await run(false))?.selectable, true);
    });

    await test('forum import refuses a 2.0 class and writes nothing', async () => {
      const card = await upload(50);
      await set('class', 'cardImage', card.url);
      await set('class', 'identity', 'de novo.');
      const before = await read();
      assert.ok(before?.cardImage && before.kitEdits?.length);
      for (const dryRun of [false, true]) {
        await assert.rejects(
          importClassTopic('https://example.test/t1-test-kit', { dryRun }),
          /classe 2\.0 e não pode ser importada/
        );
      }
      assert.deepEqual(await read(), before);

      topicName = OLD_NAME;
      const result = await importClassTopic(
        'https://example.test/t2-test-kit-old'
      );
      topicName = NAME;
      assert.equal(result.slug, OLD_SLUG);
      assert.equal(result.created, false);
    });
  } finally {
    await cleanup();
    const left = await ClassModel.countDocuments({
      slug: { $in: [SLUG, OLD_SLUG] },
    });
    console.log(
      `cleanup: ${left} classe(s), ${await ImageModel.countDocuments({ _id: { $in: images } })} imagem(ns) restantes`
    );
    await disconnectDB();
  }
  console.log(`\n${passed} testes passaram.`);
}

main().catch(async (error) => {
  console.error(error);
  process.exit(1);
});
