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
import { PORTAL_CONTENT } from '../lib/portalContent';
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
const edit = (title: string) => {
  const c = structuredClone(PORTAL_CONTENT);
  c.worldTitle = title;
  return c;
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
      assert.equal(state.draft.worldTitle, 'Rascunho 1');
      assert.equal(state.published.worldTitle, PORTAL_CONTENT.worldTitle);
      assert.equal(state.draftUpdatedBy, 'tester');
    });

    await test('rev errado gera conflito com o estado atual', async () => {
      await assert.rejects(
        () => saveDraft(KEY, edit('X'), 0, actor),
        (e: unknown) =>
          e instanceof PortalConflictError &&
          e.current.rev === 1 &&
          e.current.draft.worldTitle === 'Rascunho 1'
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
      bad.steps[0].action.href = 'javascript:alert(1)';
      await assert.rejects(
        () => saveDraft(KEY, bad, 2, actor),
        PortalValidationError
      );
      assert.equal((await getPortalForEditor(KEY)).rev, 2);
    });

    await test('o público não vê o rascunho', async () => {
      const pub = await getPublishedPortal(KEY);
      assert.equal(pub.worldTitle, PORTAL_CONTENT.worldTitle);
      assert.equal(
        (await loadPublishedPortal(KEY)).worldTitle,
        PORTAL_CONTENT.worldTitle
      );
      assert.deepEqual(
        (await getPublishedPortal('test-portal-inexistente')).worldTitle,
        PORTAL_CONTENT.worldTitle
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
      assert.equal(state.published.worldTitle, 'Rascunho 2');
      assert.equal((await getPublishedPortal(KEY)).worldTitle, 'Rascunho 2');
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
      assert.equal(state.draft.worldTitle, 'Rascunho 2');
      await assert.rejects(
        () => discardDraft(KEY, 4, actor),
        PortalConflictError
      );
    });

    await test('restaurar copia a revisão para o rascunho, sem publicar', async () => {
      const [first] = await listRevisions(KEY);
      let state = await saveDraft(KEY, edit('Outro'), 5, actor);
      state = await restoreRevision(KEY, first.id, state.rev, actor);
      assert.equal(state.draft.worldTitle, 'Rascunho 2');
      assert.equal(state.published.worldTitle, 'Rascunho 2');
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
        .lean<{ content: { worldTitle: string } }[]>();
      assert.equal(publishes.length, PORTAL_REVISIONS_KEEP);
      assert.deepEqual(
        publishes.map((p) => p.content.worldTitle),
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
      content.steps[0].image = `/api/images/${used.id}`;
      const state = await getPortalForEditor(KEY);
      await saveDraft(KEY, content, state.rev, actor);

      await deleteUnreferencedImages([used.id, orphan.id]);
      assert.ok(await ImageModel.exists({ _id: used.id }), 'citada fica');
      assert.equal(await ImageModel.exists({ _id: orphan.id }), null);
    });
  } finally {
    await Portal.deleteMany({ key: { $in: [KEY, PRUNE_KEY] } });
    await PortalRevision.deleteMany({ portalKey: { $in: [KEY, PRUNE_KEY] } });
    await ImageModel.deleteMany({ _id: { $in: imageIds } });
    await disconnectDB();
  }
  console.log(`\n${passed} teste(s) passaram`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
