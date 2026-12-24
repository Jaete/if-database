/**
 * Fluxo de rascunho/publicação da tela inicial contra o banco REAL, com uma
 * chave de teste própria (`test-home-<aleatório>`, NUNCA 'home' nem 'main'),
 * removida no fim. Roda com `npm run test:home:db`.
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { connectDB, disconnectDB } from '../lib/db';
import Portal from '../db/portal/portals';
import PortalRevision from '../db/portalRevisions/portalRevisions';
import type { IHomeContent } from '../db/home/home';
import { HOME_DEFAULTS } from '../lib/homeContent';
import { missingImageErrors } from '../app/api/portal/_shared';
import {
  PortalConflictError,
  PortalNotFoundError,
  PortalValidationError,
  discardDraft,
  getPortalForEditor,
  publishDraft,
  saveDraft,
} from '../services/portal.service';
import { HOME_KIND, loadPublishedHome } from '../services/homeContent.service';

if (process.env.ALLOW_DB_TESTS !== '1') {
  console.error('Recusado: este teste grava no banco. Use ALLOW_DB_TESTS=1.');
  process.exit(1);
}

const KEY = `test-home-${randomBytes(6).toString('hex')}`;
const actor = { username: 'tester' };
const moved = (x: number): IHomeContent => {
  const content = structuredClone(HOME_DEFAULTS);
  content.plates.mundo.x = x;
  return content;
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

async function main() {
  await connectDB();
  try {
    await test('sem documento serve o padrão e não publica nada', async () => {
      assert.deepEqual(await loadPublishedHome(KEY), HOME_DEFAULTS);
      const state = await getPortalForEditor(KEY, HOME_KIND);
      assert.equal(state.rev, 0);
      assert.deepEqual(state.draft, HOME_DEFAULTS);
      await assert.rejects(
        publishDraft(KEY, 0, actor, HOME_KIND),
        PortalNotFoundError
      );
    });

    await test('o primeiro salvar cria o rascunho; publicado = padrão', async () => {
      const state = await saveDraft(KEY, moved(30), 0, actor, HOME_KIND);
      assert.equal(state.rev, 1);
      assert.equal(state.draft.plates.mundo.x, 30);
      assert.deepEqual(state.published, HOME_DEFAULTS);
      assert.deepEqual(await loadPublishedHome(KEY), HOME_DEFAULTS);
    });

    await test('conteúdo inválido é recusado', async () => {
      await assert.rejects(
        saveDraft(KEY, moved(500), 1, actor, HOME_KIND),
        PortalValidationError
      );
    });

    await test('revisão antiga dá conflito com o estado atual', async () => {
      await assert.rejects(
        saveDraft(KEY, moved(40), 0, actor, HOME_KIND),
        (error) =>
          error instanceof PortalConflictError &&
          error.current.rev === 1 &&
          (error.current.draft as unknown as IHomeContent).plates.mundo.x === 30
      );
    });

    await test('publicar leva o rascunho ao ar e grava a revisão', async () => {
      const state = await publishDraft(KEY, 1, actor, HOME_KIND);
      assert.equal(state.rev, 2);
      assert.equal(state.publishedBy, 'tester');
      assert.equal((await loadPublishedHome(KEY)).plates.mundo.x, 30);
      assert.equal(await PortalRevision.countDocuments({ portalKey: KEY }), 1);
    });

    await test('descartar volta ao publicado', async () => {
      await saveDraft(KEY, moved(60), 2, actor, HOME_KIND);
      const state = await discardDraft(KEY, 3, actor, HOME_KIND);
      assert.equal(state.draft.plates.mundo.x, 30);
    });

    await test('imagem enviada que não existe é apontada', async () => {
      const content = structuredClone(HOME_DEFAULTS);
      content.background.image = `/api/images/${'0'.repeat(24)}`;
      const errors = await missingImageErrors(content);
      assert.deepEqual(
        errors.map((error) => error.path),
        ['background.image']
      );
      assert.deepEqual(await missingImageErrors(HOME_DEFAULTS), []);
    });
  } finally {
    await Portal.deleteMany({ key: KEY });
    await PortalRevision.deleteMany({ portalKey: KEY });
    await disconnectDB();
  }
  console.log(`${passed} testes passaram`);
}

void main();
