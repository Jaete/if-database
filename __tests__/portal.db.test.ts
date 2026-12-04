/**
 * Serviço do portal contra o banco REAL, com uma chave de teste própria
 * (`test-portal-<aleatório>`, NUNCA 'main'), removida no fim. As imagens
 * criadas também são removidas.
 * Roda com `ALLOW_DB_TESTS=1 npm run test:portal:db`; sem a variável, recusa.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { connectDB, disconnectDB } from '../lib/db';
import ImageModel from '../db/images/images';
import Portal from '../db/portal/portals';
import PortalRevision from '../db/portalRevisions/portalRevisions';
import User from '../db/users/users';
import type { IPortalContent, IPortalRegionsBlock } from '../db/portal/portal';
import { PORTAL_CONTENT } from '../lib/portalContent';
import { PORTAL_CONTENT_V1 } from './fixtures/portalContentV1';
import { PORTAL_REVISIONS_KEEP } from '../lib/portalLimits';
import {
  PORTAL_RESTORES_KEEP,
  PortalConflictError,
  PortalEditorError,
  PortalValidationError,
  addEditor,
  discardDraft,
  getPortalForEditor,
  getPublishedPortal,
  isPortalEditorName,
  listEditors,
  listRevisions,
  loadPublishedPortal,
  publishDraft,
  removeEditor,
  restoreRevision,
  saveDraft,
} from '../services/portal.service';
import {
  createImage,
  deleteUnreferencedImages,
} from '../services/image.service';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const KEY = `test-portal-${randomBytes(6).toString('hex')}`;
const PRUNE_KEY = `test-portal-${randomBytes(6).toString('hex')}`;
const actor = { username: 'tester' };
// The "Destaques do mundo" block carries the title the tests edit.
const world = (c: IPortalContent) => c.rows[1].blocks[0] as IPortalRegionsBlock;
const titleOf = (c: IPortalContent) => world(c).title;
const edit = (title: string) => {
  const c = structuredClone(PORTAL_CONTENT);
  world(c).title = title;
  return c;
};
// Stored v1 shape, which the typed model no longer allows.
const v1Doc = PORTAL_CONTENT_V1 as unknown as IPortalContent;
const LEGACY_KEY = `test-portal-${randomBytes(6).toString('hex')}`;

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

const imageIds: string[] = [];

async function main() {
  await connectDB();
  assert.notEqual(KEY, 'main');
  assert.notEqual(PRUNE_KEY, 'main');
  try {
    await test('rev 0 com documento ausente cria (upsert) e publicado = embutido', async () => {
      assert.equal((await getPortalForEditor(KEY)).rev, 0);
      const state = await saveDraft(KEY, edit('Rascunho 1'), 0, actor);
      assert.equal(state.rev, 1);
      assert.equal(titleOf(state.draft), 'Rascunho 1');
      assert.equal(titleOf(state.published), titleOf(PORTAL_CONTENT));
      assert.equal(state.draftUpdatedBy, 'tester');
    });

    await test('rev errado gera conflito com o estado atual', async () => {
      await assert.rejects(
        () => saveDraft(KEY, edit('X'), 0, actor),
        (e: unknown) =>
          e instanceof PortalConflictError &&
          e.current.rev === 1 &&
          titleOf(e.current.draft) === 'Rascunho 1'
      );
      await assert.rejects(
        () => saveDraft(KEY, edit('X'), 7, actor),
        PortalConflictError
      );
    });

    await test('rev certo avança; conteúdo inválido não grava', async () => {
      const state = await saveDraft(KEY, edit('Rascunho 2'), 1, actor);
      assert.equal(state.rev, 2);
      const bad = edit('Y');
      (
        bad.rows[0].blocks[0] as { items: { action: { href: string } }[] }
      ).items[0].action.href = 'javascript:alert(1)';
      await assert.rejects(
        () => saveDraft(KEY, bad, 2, actor),
        PortalValidationError
      );
      assert.equal((await getPortalForEditor(KEY)).rev, 2);
    });

    await test('o público não vê o rascunho', async () => {
      const pub = await getPublishedPortal(KEY);
      assert.equal(titleOf(pub), titleOf(PORTAL_CONTENT));
      assert.equal(
        titleOf(await loadPublishedPortal(KEY)),
        titleOf(PORTAL_CONTENT)
      );
      assert.deepEqual(
        titleOf(await getPublishedPortal('test-portal-inexistente')),
        titleOf(PORTAL_CONTENT)
      );
    });

    await test('publicar: rev errado falha; certo publica e grava revisão', async () => {
      await assert.rejects(
        () => publishDraft(KEY, 1, actor),
        PortalConflictError
      );
      const state = await publishDraft(KEY, 2, actor);
      assert.equal(state.rev, 3);
      assert.equal(state.publishedRev, 3);
      assert.equal(titleOf(state.published), 'Rascunho 2');
      assert.equal(titleOf(await getPublishedPortal(KEY)), 'Rascunho 2');
      const revs = await listRevisions(KEY);
      assert.equal(revs.length, 1);
      assert.equal(revs[0].action, 'publish');
      assert.equal(revs[0].by, 'tester');
      assert.equal('content' in revs[0], false);
    });

    await test('descartar devolve o rascunho ao publicado', async () => {
      let state = await saveDraft(KEY, edit('Rascunho 3'), 3, actor);
      assert.equal(state.rev, 4);
      state = await discardDraft(KEY, 4, actor);
      assert.equal(state.rev, 5);
      assert.equal(titleOf(state.draft), 'Rascunho 2');
      await assert.rejects(
        () => discardDraft(KEY, 4, actor),
        PortalConflictError
      );
    });

    await test('restaurar copia a revisão para o rascunho, sem publicar', async () => {
      const [first] = await listRevisions(KEY);
      let state = await saveDraft(KEY, edit('Outro'), 5, actor);
      state = await restoreRevision(KEY, first.id, state.rev, actor);
      assert.equal(titleOf(state.draft), 'Rascunho 2');
      assert.equal(titleOf(state.published), 'Rascunho 2');
      await assert.rejects(
        () => restoreRevision(KEY, 'zzz', state.rev, actor),
        /Revisão não encontrada/
      );
      const revs = await listRevisions(KEY);
      assert.equal(revs[0].action, 'restore');
    });

    await test(`poda mantém as últimas ${PORTAL_REVISIONS_KEEP} revisões`, async () => {
      let state = await getPortalForEditor(KEY);
      for (let i = 0; i < PORTAL_REVISIONS_KEEP + 3; i += 1) {
        state = await saveDraft(KEY, edit(`Volta ${i}`), state.rev, actor);
        state = await publishDraft(KEY, state.rev, actor);
      }
      assert.equal(
        await PortalRevision.countDocuments({
          portalKey: KEY,
          action: 'publish',
        }),
        PORTAL_REVISIONS_KEEP
      );
      const revs = await listRevisions(KEY);
      assert.equal(
        revs.filter((r) => r.action === 'publish').length,
        PORTAL_REVISIONS_KEEP
      );
      assert.equal(revs[0].rev, state.rev);
    });

    await test(`publicar > ${PORTAL_REVISIONS_KEEP} vezes com restores no meio mantém as ${PORTAL_REVISIONS_KEEP} publicações mais recentes`, async () => {
      const total = PORTAL_REVISIONS_KEEP + 5;
      let state = await saveDraft(PRUNE_KEY, edit('Pub 0'), 0, actor);
      state = await publishDraft(PRUNE_KEY, state.rev, actor);
      for (let i = 1; i < total; i += 1) {
        state = await saveDraft(PRUNE_KEY, edit(`Pub ${i}`), state.rev, actor);
        state = await publishDraft(PRUNE_KEY, state.rev, actor);
        if (i % 2 === 0) {
          const [newest] = await listRevisions(PRUNE_KEY);
          state = await restoreRevision(PRUNE_KEY, newest.id, state.rev, actor);
        }
      }
      const publishes = await PortalRevision.find({
        portalKey: PRUNE_KEY,
        action: 'publish',
      })
        .sort({ at: -1, _id: -1 })
        .lean<{ content: IPortalContent }[]>();
      assert.equal(publishes.length, PORTAL_REVISIONS_KEEP);
      assert.deepEqual(
        publishes.map((p) => titleOf(p.content)),
        Array.from(
          { length: PORTAL_REVISIONS_KEEP },
          (_, k) => `Pub ${total - 1 - k}`
        )
      );
      const restores = await PortalRevision.countDocuments({
        portalKey: PRUNE_KEY,
        action: 'restore',
      });
      assert.equal(restores, PORTAL_RESTORES_KEEP);
    });

    await test('documento v1 antigo: leitura em v2, publicar valida e grava v2, restaurar revisão v1', async () => {
      const at = new Date();
      await Portal.create({
        key: LEGACY_KEY,
        draft: v1Doc,
        published: v1Doc,
        rev: 4,
        publishedRev: 4,
        draftUpdatedBy: 'seed',
        draftUpdatedAt: at,
        publishedBy: 'seed',
        publishedAt: at,
        editors: [],
      });
      const state = await getPortalForEditor(LEGACY_KEY);
      assert.equal(state.draft.schemaVersion, 2);
      assert.equal(state.published.schemaVersion, 2);
      assert.deepEqual(state.draft, PORTAL_CONTENT);
      assert.deepEqual(await loadPublishedPortal(LEGACY_KEY), PORTAL_CONTENT);

      const published = await publishDraft(LEGACY_KEY, 4, actor);
      assert.equal(published.rev, 5);
      const raw = await Portal.findOne({ key: LEGACY_KEY }).lean<{
        published: IPortalContent;
      } | null>();
      assert.equal(raw?.published.schemaVersion, 2);
      assert.deepEqual(raw?.published, PORTAL_CONTENT);

      // A revision stored as v1 comes back as a v2 draft.
      const revision = await PortalRevision.create({
        portalKey: LEGACY_KEY,
        at,
        by: 'seed',
        action: 'publish',
        content: v1Doc,
        rev: 1,
      });
      const restored = await restoreRevision(
        LEGACY_KEY,
        String(revision._id),
        published.rev,
        actor
      );
      assert.equal(restored.draft.schemaVersion, 2);
      assert.deepEqual(restored.draft, PORTAL_CONTENT);
    });

    await test('conteúdo v1 vindo do painel antigo é recusado em saveDraft', async () => {
      const state = await getPortalForEditor(KEY);
      await assert.rejects(
        () => saveDraft(KEY, PORTAL_CONTENT_V1, state.rev, actor),
        (e: unknown) =>
          e instanceof PortalValidationError &&
          e.errors.some((x) => x.path === 'schemaVersion')
      );
    });

    await test('editores: adiciona, não duplica, valida usuário, remove', async () => {
      const anyUser = await User.findOne().select('username').lean<{
        username: string;
      } | null>();
      assert.ok(anyUser, 'o banco precisa ter ao menos um usuário');
      assert.equal(await isPortalEditorName(anyUser.username, KEY), false);
      const list = await addEditor(KEY, anyUser.username, { username: 'dono' });
      assert.equal(list.length, 1);
      assert.equal(list[0].addedBy, 'dono');
      assert.equal(await isPortalEditorName(anyUser.username, KEY), true);
      await assert.rejects(
        () => addEditor(KEY, anyUser.username, actor),
        (e: unknown) => e instanceof PortalEditorError && e.code === 'duplicate'
      );
      await assert.rejects(
        () => addEditor(KEY, `nao-existe-${KEY}`, actor),
        (e: unknown) =>
          e instanceof PortalEditorError && e.code === 'missing-user'
      );
      assert.equal((await listEditors(KEY)).length, 1);
      assert.deepEqual(await removeEditor(KEY, anyUser.username), []);
      assert.equal(await isPortalEditorName(anyUser.username, KEY), false);
    });

    await test('imagem referenciada sobrevive a deleteUnreferencedImages', async () => {
      const png = await sharp({
        create: {
          width: 8,
          height: 8,
          channels: 3,
          background: { r: 200, g: 100, b: 50 },
        },
      })
        .png()
        .toBuffer();
      const used = await createImage(png, 'tester');
      const orphan = await createImage(png, 'tester');
      imageIds.push(used.id, orphan.id);

      const content = edit('Com imagem');
      (
        content.rows[0].blocks[0] as { items: { image: string }[] }
      ).items[0].image = `/api/images/${used.id}`;
      const state = await getPortalForEditor(KEY);
      await saveDraft(KEY, content, state.rev, actor);

      // A v1 revision (old shape) citing an image also keeps it alive.
      const inV1 = await createImage(png, 'tester');
      imageIds.push(inV1.id);
      const legacy = structuredClone(PORTAL_CONTENT_V1);
      legacy.steps[0].image = `/api/images/${inV1.id}`;
      await PortalRevision.create({
        portalKey: KEY,
        at: new Date(),
        by: 'seed',
        action: 'publish',
        content: legacy as unknown as IPortalContent,
        rev: 0,
      });

      await deleteUnreferencedImages([used.id, orphan.id, inV1.id]);
      assert.ok(await ImageModel.exists({ _id: used.id }), 'citada fica');
      assert.ok(await ImageModel.exists({ _id: inV1.id }), 'citada em v1 fica');
      assert.equal(await ImageModel.exists({ _id: orphan.id }), null);
    });
  } finally {
    await Portal.deleteMany({ key: { $in: [KEY, PRUNE_KEY, LEGACY_KEY] } });
    await PortalRevision.deleteMany({
      portalKey: { $in: [KEY, PRUNE_KEY, LEGACY_KEY] },
    });
    await ImageModel.deleteMany({ _id: { $in: imageIds } });
    await disconnectDB();
  }
  console.log(`\n${passed} teste(s) passaram`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
