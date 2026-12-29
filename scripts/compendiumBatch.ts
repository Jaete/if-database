import 'dotenv/config';
import { readFile, writeFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import { getConnectionString } from '../lib/db';
import { parseCompendiumDoc } from '../lib/compendiumDoc';
import { loadRecords, runImport } from '../services/compendium.service';

/**
 * Exporta (JSON) e importa (JSON ou Markdown) magias e talentos em lote.
 *
 *   npx tsx ./scripts/compendiumBatch.ts export spells magias.json
 *   npx tsx ./scripts/compendiumBatch.ts import spells magias.json
 *   npx tsx ./scripts/compendiumBatch.ts import spells magias.json --apply
 *
 * Sem `--apply` a importação só mostra a prévia. Com qualquer erro, nada é
 * gravado. Registro novo sem `status` entra como rascunho.
 */
async function main() {
  const [action, kind, file] = process.argv.slice(2);
  if (
    (action !== 'export' && action !== 'import') ||
    (kind !== 'spells' && kind !== 'talents') ||
    !file
  ) {
    throw new Error('Uso: <export|import> <spells|talents> <arquivo.json>');
  }

  await mongoose.connect(getConnectionString());

  if (action === 'export') {
    const clean = (await loadRecords(kind)).map((doc) => {
      const copy = { ...doc };
      for (const key of ['__v', 'createdAt', 'updatedAt', 'importedAt']) {
        delete copy[key];
      }
      return copy;
    });
    await writeFile(file, `${JSON.stringify(clean, null, 2)}\n`);
    console.log(`${clean.length} registros em ${file}`);
    return;
  }

  const source = await readFile(file, 'utf8');
  const doc = /\.(md|markdown)$/i.test(file)
    ? parseCompendiumDoc(kind, source)
    : { entries: JSON.parse(source), errors: [] };
  const plan = await runImport(
    kind,
    doc.entries,
    doc.errors.length === 0 && process.argv.includes('--apply')
  );
  plan.errors.unshift(...doc.errors);

  console.log(
    `novos: ${plan.create.length} · alterados: ${plan.update.length} · ` +
      `iguais: ${plan.unchanged} · com erro: ${plan.errors.length}`
  );
  for (const doc of plan.create) console.log(`  + ${doc.slug}`);
  for (const item of plan.update) {
    console.log(`  ~ ${item.slug}: ${Object.keys(item.set).join(', ')}`);
  }
  for (const error of plan.errors) console.log(`  ! ${error}`);

  if (plan.errors.length > 0) process.exitCode = 1;
  if (plan.applied) console.log('Gravado.');
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
