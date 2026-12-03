import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import Portal from '../db/portal/portals';
import { PORTAL_CONTENT } from '../lib/portalContent';
import { validatePortalContent } from '../lib/portalValidate';
import { PORTAL_KEY } from '../services/portal.service';

/**
 * Cria o documento do portal (coleção `portals`, key 'main') com o conteúdo
 * embutido em lib/portalContent.ts como rascunho e como publicado.
 * Idempotente: se o documento já existe, não toca em nada.
 * Dry-run por padrão.
 *
 *   npm run portal:seed
 *   npm run portal:seed -- --apply
 */
async function main() {
  const apply = process.argv.includes('--apply');

  const check = validatePortalContent(PORTAL_CONTENT);
  if (!check.ok) {
    console.error('PORTAL_CONTENT não passa no validador:');
    for (const e of check.errors) console.error(`  ${e.path}: ${e.message}`);
    process.exitCode = 1;
    return;
  }

  await connectDB();
  const existing = await Portal.findOne({ key: PORTAL_KEY })
    .select('rev publishedRev draftUpdatedBy publishedBy')
    .lean();

  console.log(apply ? 'Modo: GRAVANDO\n' : 'Modo: simulação (use --apply)\n');
  console.log('Antes:');
  console.log(
    existing
      ? `  documento '${PORTAL_KEY}' existe (rev ${existing.rev}, publicado na rev ${existing.publishedRev}). Nada será alterado.`
      : `  documento '${PORTAL_KEY}' não existe.`
  );
  console.log('Depois:');
  if (existing) {
    console.log('  igual ao antes.');
    return;
  }
  const c = PORTAL_CONTENT;
  console.log(
    `  rascunho = publicado = conteúdo embutido (rev 0, por 'seed'): ` +
      `${c.nav.length} itens de menu, ${c.steps.length} passos, ` +
      `${c.regions.length} regiões, ${c.quests.length} aventuras, ` +
      `${c.news.length} notícias, ${c.events.length} eventos, ` +
      `${c.characters.length} personagens, ${c.topics.length} tópicos, ` +
      `${c.socials.length} redes, ${c.layout.length} blocos de layout.`
  );
  if (!apply) return;

  const now = new Date();
  try {
    await Portal.create({
      key: PORTAL_KEY,
      draft: PORTAL_CONTENT,
      published: PORTAL_CONTENT,
      rev: 0,
      draftUpdatedBy: 'seed',
      draftUpdatedAt: now,
      publishedBy: 'seed',
      publishedAt: now,
      publishedRev: 0,
      editors: [],
    });
    console.log('\nDocumento criado.');
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      console.log('\nOutro processo criou o documento antes; nada a fazer.');
      return;
    }
    throw error;
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
