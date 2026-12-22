/**
 * Race document import against the REAL database. Writes only races, sheets and
 * images whose slug/uploader starts with `zz-teste-doc`; everything is removed
 * in `finally`. No network (the art download is injected).
 * Run with `ALLOW_DB_TESTS=1 npm run test:race-doc:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { connectDB, disconnectDB } from '../lib/db';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const PREFIX = 'zz-teste-doc';
const UPLOADER = PREFIX;
const BASE = fs.readFileSync(
  path.join(__dirname, 'fixtures', 'raceDoc', 'valido.md'),
  'utf8'
);
const doc = (suffix: string) =>
  BASE.replaceAll('Tessarins', `Zz Teste Doc ${suffix}`);
// Same race with the sub-race Beta renamed (slug beta → gama).
const withoutBeta = (text: string) => text.replaceAll('Beta', 'Gama');

async function main() {
  await connectDB();
  const { default: RaceModel } = await import('../db/races/races');
  const { default: PlayerModel } = await import('../db/players/players');
  const { default: ImageModel } = await import('../db/images/images');
  const service = await import('../services/raceDoc.service');
  const { RaceDocError } = service;

  const clean = async () => {
    await PlayerModel.deleteMany({ slug: new RegExp(`^${PREFIX}`) });
    await RaceModel.deleteMany({ slug: new RegExp(`^${PREFIX}`) });
    await ImageModel.deleteMany({ uploadedBy: UPLOADER });
  };
  for (const sig of ['SIGINT', 'SIGTERM'] as const) {
    process.once(sig, () => void clean().finally(() => process.exit(1)));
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
  const status = async (promise: Promise<unknown>) => {
    try {
      await promise;
    } catch (error) {
      assert.ok(error instanceof RaceDocError, String(error));
      return error;
    }
    assert.fail('should have been refused');
  };
  const apply = (
    text: string,
    slug: string,
    mode: 'create' | 'replace',
    expectedUpdatedAt?: string
  ) =>
    service.applyRaceDoc(text, {
      mode,
      expectedSlug: slug,
      expectedUpdatedAt,
      user: UPLOADER,
    });

  try {
    await clean();

    await test('preview does not write', async () => {
      const slug = `${PREFIX}-prev`;
      const before = await RaceModel.countDocuments({});
      const preview = await service.previewRaceDoc(doc('Prev'));
      assert.equal(preview.data?.slug, slug);
      assert.equal(preview.conflict, null);
      assert.equal(await RaceModel.countDocuments({}), before);
      assert.equal(await RaceModel.exists({ slug }), null);
    });

    const A = `${PREFIX}-a`;
    const textA = doc('A');

    await test('apply create writes a managed race', async () => {
      const result = await apply(textA, A, 'create');
      assert.equal(result.created, true);
      assert.ok(result.pendingImages.length > 0);
      const stored = await RaceModel.findOne({ slug: A }).lean();
      assert.equal(stored?.managed, true);
      assert.equal(stored?.subraces.length, 2);
    });

    await test('create again is 409; slug mismatch is 409', async () => {
      const again = await status(apply(textA, A, 'create'));
      assert.equal(again.status, 409);
      assert.equal(again.reason, 'exists');
      assert.match(again.message, /Substituir/);
      assert.equal(
        (await status(apply(textA, `${PREFIX}-outro`, 'create'))).status,
        409
      );
    });

    await test('errors in the document are 422 and write nothing', async () => {
      const e = await status(apply('# nada', A, 'create'));
      assert.equal(e.status, 422);
    });

    await test('forum race: create is 409, replace needs confirmation', async () => {
      const slug = `${PREFIX}-forum`;
      await RaceModel.create({ name: 'Forum', slug, managed: false });
      const text = doc('Forum');
      const created = await status(apply(text, slug, 'create'));
      assert.equal(created.status, 409);
      assert.equal(created.reason, 'exists');
      const preview = await service.previewRaceDoc(text);
      assert.equal(preview.conflict?.managed, false);
      const at = preview.conflict!.updatedAt;
      const refused = await status(apply(text, slug, 'replace', at));
      assert.equal(refused.status, 409);
      assert.equal(refused.reason, 'needs-confirmation');
      assert.equal((await RaceModel.findOne({ slug }).lean())?.managed, false);
      const result = await service.applyRaceDoc(text, {
        mode: 'replace',
        expectedSlug: slug,
        expectedUpdatedAt: at,
        confirmForumConversion: true,
        user: UPLOADER,
      });
      assert.equal(result.created, false);
      const stored = await RaceModel.findOne({ slug }).lean();
      assert.equal(stored?.managed, true);
      assert.equal(stored?.subraces.length, 2);
    });

    await test('replace a race without sub-races (Moogles-like): the document wins', async () => {
      const slug = `${PREFIX}-sol`;
      const text = fs
        .readFileSync(
          path.join(__dirname, 'fixtures', 'raceDoc', 'sem-subracas.md'),
          'utf8'
        )
        .replaceAll('Solitários', 'Zz Teste Doc Sol');
      await RaceModel.create({
        name: 'Zz Teste Doc Sol',
        slug,
        managed: false,
        summary: 'Frase antiga',
        images: [{ url: 'https://i.ibb.co/moogle.png', focus: '30% 30%' }],
        traits: [
          { name: 'Antiga Magia', description: 'x' },
          { name: 'Olhar Fixo', description: 'x' },
        ],
        subraces: [],
      });
      const preview = await service.previewRaceDoc(text);
      assert.equal(preview.data?.slug, slug);
      const items = preview.conflict!.review.groups.flatMap((g) => g.items);
      assert.equal(
        items.find((i) => i.id === 'trait:Antiga Magia')?.state,
        'removed'
      );
      assert.equal(
        items.find((i) => i.id === 'image:race:0')?.state,
        'changed'
      );
      const result = await service.applyRaceDoc(text, {
        mode: 'replace',
        expectedSlug: slug,
        expectedUpdatedAt: preview.conflict!.updatedAt,
        confirmForumConversion: true,
        user: UPLOADER,
      });
      assert.ok(result.pendingImages.every((p) => p.convertible));
      const stored = await RaceModel.findOne({ slug }).lean();
      assert.deepEqual(
        stored?.traits.map((t: { name: string }) => t.name),
        preview.data!.traits.map((t) => t.name)
      );
      assert.equal(stored?.images[0].url, preview.data!.images[0].url);
      assert.equal(stored?.images[0].focus, '50% 10%');
      // Summary is the only fallback: the document has none.
      assert.equal(stored?.summary, 'Frase antiga');
    });

    await test('replace: stale updatedAt is 409', async () => {
      const preview = await service.previewRaceDoc(textA);
      assert.ok(preview.conflict);
      const e = await status(
        apply(textA, A, 'replace', '2000-01-01T00:00:00.000Z')
      );
      assert.equal(e.status, 409);
      assert.equal(e.reason, 'stale');
      assert.equal((await status(apply(textA, A, 'replace'))).status, 400);
    });

    await test('replace keeps _id and createdAt; document art wins', async () => {
      const first = await RaceModel.findOne({ slug: A }).lean();
      const documentArt = first!.images[0].url;
      await RaceModel.updateOne(
        { slug: A },
        {
          $set: {
            summary: 'Resumo do teste',
            'images.0.url': 'https://exemplo.test/atual.png',
            'images.0.focus': '10% 20%',
            'subraces.0.image': {
              url: 'https://exemplo.test/sub-atual.png',
              focus: '1% 2%',
            },
          },
        }
      );
      const current = await RaceModel.findOne({ slug: A }).lean();
      const preview = await service.previewRaceDoc(textA);
      const cover = preview
        .conflict!.review.groups.flatMap((g) => g.items)
        .find((i) => i.id === 'image:race:0');
      assert.equal(cover?.state, 'changed');
      const result = await apply(
        textA,
        A,
        'replace',
        preview.conflict!.updatedAt
      );
      assert.equal(result.created, false);
      const after = await RaceModel.findOne({ slug: A }).lean();
      assert.equal(String(after!._id), String(first!._id));
      assert.equal(
        new Date(after!.createdAt as Date).getTime(),
        new Date(first!.createdAt as Date).getTime()
      );
      // Only the summary falls back to the current value.
      assert.equal(after!.summary, 'Resumo do teste');
      assert.equal(after!.images[0].url, documentArt);
      assert.equal(after!.images[0].focus, '50% 10%');
      assert.notEqual(
        after!.subraces[0].image?.url,
        'https://exemplo.test/sub-atual.png'
      );
      assert.equal(after!.subraces[0].image?.focus, '50% 10%');
      assert.ok(
        new Date(after!.updatedAt as Date) >=
          new Date(current!.updatedAt as Date)
      );
    });

    await test('replace blocked when a sheet would be orphaned', async () => {
      const raceDoc = await RaceModel.findOne({ slug: A }).lean();
      const sheetSlug = `${PREFIX}-ficha`;
      await PlayerModel.collection.insertOne({
        name: 'Ficha de teste',
        slug: sheetSlug,
        status: 'draft',
        raceId: new mongoose.Types.ObjectId(String(raceDoc!._id)),
        raceChoice: { subrace: 'beta' },
      });
      const next = withoutBeta(textA);
      const preview = await service.previewRaceDoc(next);
      assert.equal(preview.conflict?.affected.length, 1);
      assert.deepEqual(
        preview.conflict?.removedSubraces.map((s) => s.slug),
        ['beta']
      );
      const blocked = preview.conflict?.review.groups
        .flatMap((g) => g.items)
        .find((i) => i.id === 'sub:beta');
      assert.equal(blocked?.state, 'removed');
      assert.equal(blocked?.blocking?.affected.length, 1);
      const e = await status(
        apply(next, A, 'replace', preview.conflict!.updatedAt)
      );
      assert.equal(e.status, 409);
      assert.equal(e.reason, 'orphans');
      assert.equal((e.details?.affected as unknown[]).length, 1);
      const still = await RaceModel.findOne({ slug: A }).lean();
      assert.equal(still!.subraces.length, 2);

      // Once the sheet no longer points to Beta the replace goes through.
      await PlayerModel.updateOne(
        { slug: sheetSlug },
        { $set: { 'raceChoice.subrace': 'alfa' } }
      );
      const ok = await apply(next, A, 'replace', preview.conflict!.updatedAt);
      assert.equal(ok.created, false);
    });

    await test('convertRaceArt: conditional update, 409 deletes the new image', async () => {
      const slug = `${PREFIX}-art`;
      const url = 'https://img.exemplo.com/zzteste.png';
      await RaceModel.create({
        name: 'Art',
        slug,
        images: [{ url, focus: '30% 40%' }],
        subraces: [],
      });
      const png = await sharp({
        create: {
          width: 8,
          height: 8,
          channels: 3,
          background: { r: 10, g: 20, b: 30 },
        },
      })
        .png()
        .toBuffer();
      const answer = () => ({
        status: 200,
        headers: { 'content-type': 'image/png' },
        body: (async function* () {
          yield new Uint8Array(png);
        })(),
      });
      const resolve = async () => [
        { address: '93.184.216.34', family: 4 as const },
      ];
      const fetchImpl = async () => answer();
      const images = () => ImageModel.countDocuments({ uploadedBy: UPLOADER });
      const before = await images();

      // The field changes while the download runs.
      const racing = (async () => {
        await RaceModel.updateOne(
          { slug },
          { $set: { 'images.0.url': 'https://img.exemplo.com/outra.png' } }
        );
        return answer();
      }) as unknown as typeof fetchImpl;
      const e = await status(
        service.convertRaceArt(slug, { where: 'race', url }, UPLOADER, {
          fetchImpl: racing,
          resolve,
        })
      );
      assert.equal(e.status, 409);
      assert.equal(await images(), before);

      await RaceModel.updateOne({ slug }, { $set: { 'images.0.url': url } });
      const done = await service.convertRaceArt(
        slug,
        { where: 'race', url },
        UPLOADER,
        { fetchImpl, resolve }
      );
      assert.match(done.url, /^\/api\/images\/[0-9a-f]{24}$/);
      const stored = await RaceModel.findOne({ slug }).lean();
      assert.equal(stored!.images[0].url, done.url);
      assert.equal(stored!.images[0].focus, '30% 40%');
      assert.equal(await images(), before + 1);
    });
  } finally {
    await clean();
    await disconnectDB();
  }
  console.log(`\n${passed} passed`);
}

void main().catch((error) => {
  console.error(error);
  process.exit(1);
});
