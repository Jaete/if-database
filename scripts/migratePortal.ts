import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import Portal from '../db/portal/portals';
import { upgradePortalContent } from '../lib/portalMigrate';
import { validatePortalContent } from '../lib/portalValidate';
import type { IPortalContent } from '../db/portal/portal';
import { PORTAL_KEY } from '../services/portal.service';

/**
 * Migra o rascunho e o publicado do portal (key 'main') de schemaVersion 1
 * para 2 (blocos modulares). Dry-run por padrão: só mostra antes/depois.
 * Com --apply grava draft e published com filtro { key, rev } e SEM mexer em
 * `rev` (o painel que estiver aberto continua com a revisão certa). Não toca
 * nas revisões do histórico (ficam v1; restaurar faz o upgrade). Idempotente.
 *
 *   npm run portal:migrate
 *   npm run portal:migrate -- --apply
 */
const version = (v: unknown) =>
  typeof v === 'object' && v !== null
    ? (v as { schemaVersion?: unknown }).schemaVersion
    : undefined;

function summary(v: unknown): string {
  if (version(v) === 2) {
    const c = v as IPortalContent;
    const blocks = c.rows.flatMap((row) => row.blocks);
    return `v2, ${c.rows.length} linhas, ${blocks.length} blocos (${blocks
      .map((b) => `${b?.id}${b && 'items' in b ? `:${b.items.length}` : ''}`)
      .join(', ')})`;
  }
  return `v${String(version(v))}`;
}

type Side = 'draft' | 'published';

async function main() {
  const apply = process.argv.includes('--apply');
  await connectDB();
  const doc = await Portal.findOne({ key: PORTAL_KEY }).lean<{
    rev: number;
    draft: unknown;
    published: unknown;
  } | null>();

  console.log(apply ? 'Modo: GRAVANDO\n' : 'Modo: simulação (use --apply)\n');
  if (!doc) {
    console.log(`Documento '${PORTAL_KEY}' não existe: nada a migrar.`);
    return;
  }

  const set: Partial<Record<Side, IPortalContent>> = {};
  let failed = false;
  for (const side of ['draft', 'published'] as const) {
    const before = doc[side];
    console.log(`${side}:\n  antes:  ${summary(before)}`);
    if (version(before) === 2) {
      console.log('  depois: já está em v2, não muda.');
      continue;
    }
    const check = validatePortalContent(upgradePortalContent(before));
    if (!check.ok) {
      failed = true;
      console.log('  NÃO passa no validador estrito depois do upgrade:');
      for (const e of check.errors) console.log(`    ${e.path}: ${e.message}`);
      continue;
    }
    set[side] = check.content;
    console.log(`  depois: ${summary(check.content)}`);
  }

  if (failed) {
    console.error('\nNada foi gravado: corrija o conteúdo acima antes.');
    process.exitCode = 1;
    return;
  }
  if (Object.keys(set).length === 0) {
    console.log('\nNada a fazer (idempotente).');
    return;
  }
  if (!apply) return;

  const result = await Portal.updateOne(
    { key: PORTAL_KEY, rev: doc.rev },
    {
      $set: set,
    }
  );
  console.log(
    result.modifiedCount === 1
      ? '\nMigrado (rev inalterada).'
      : '\nO documento mudou durante a migração (rev diferente): rode de novo.'
  );
  if (result.modifiedCount !== 1) process.exitCode = 1;
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
