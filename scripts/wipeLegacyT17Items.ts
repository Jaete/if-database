import 'dotenv/config';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';
import { goneItemIds } from '../services/sheetEquipment';
import { parseArgs } from './wipeLegacyT17Args';
import {
  applyRestore,
  applyWipe,
  formatPlan,
  planRestore,
  planWipe,
  type IWipeCollections,
} from '../services/itemLegacyWipe';

/**
 * Apaga o catálogo ANTIGO do t17 (Loja de Armas). O importador nunca apaga;
 * este script é o único caminho, e só mexe em `source.source: 'forum'` +
 * `source.topic: 't17'`.
 *
 *   npx tsx ./scripts/wipeLegacyT17Items.ts                  # dry-run
 *   npx tsx ./scripts/wipeLegacyT17Items.ts --apply          # backup + apaga
 *   npx tsx ./scripts/wipeLegacyT17Items.ts --restore <arquivo>          # dry-run
 *   npx tsx ./scripts/wipeLegacyT17Items.ts --restore <arquivo> --apply  # reinsere
 *
 * Sem transações no cluster, o `--apply` exige `--allow-no-transaction`.
 *
 * Opções: `--backup-dir <dir>` (padrão ~/if-database-backups, fora do repo),
 * `--expect-categories N` e `--expect-items N` (ajustam as contagens que
 * travam o wipe; use só sabendo o que está fazendo).
 */

const parsed = parseArgs(process.argv.slice(2));
if (!parsed.ok) {
  console.error(parsed.message);
  process.exit(2);
}
const opts = parsed.opts;

async function main() {
  const apply = opts.apply;
  const restoreFile = opts.restoreFile;
  const backupDir =
    opts.backupDir ?? path.join(os.homedir(), 'if-database-backups');
  const expectCategories = opts.expectCategories;
  const expectItems = opts.expectItems;

  await connectDB();
  const conn = mongoose.connection;
  const db = conn.db!;
  const reserved = new Set([
    'items',
    'itemcategories',
    'itemeffects',
    'players',
  ]);
  const names = (await db.listCollections().toArray())
    .map((c) => c.name)
    .filter((n) => !reserved.has(n) && !n.startsWith('system.'));
  const cols: IWipeCollections = {
    items: db.collection('items'),
    categories: db.collection('itemcategories'),
    effects: db.collection('itemeffects'),
    players: db.collection('players'),
    others: names.map((n) => db.collection(n)),
    client: conn.getClient(),
  };

  if (restoreFile) {
    const plan = await planRestore(cols, path.resolve(restoreFile));
    console.log(
      `Restaurar ${plan.categories.length} categorias e ${plan.items.length} itens de ${plan.file}`
    );
    if (plan.conflicts.length > 0) {
      console.error(
        'RECUSADO:\n' + plan.conflicts.map((c) => `  - ${c}`).join('\n')
      );
      process.exitCode = 1;
      return;
    }
    if (!apply) {
      console.log('Dry-run: nada gravado. Use --apply para reinserir.');
      return;
    }
    const result = await applyRestore(cols, plan);
    console.log(`Restaurado${result.transaction ? ' (em transação)' : ''}.`);
    if (result.failures.length > 0) {
      console.error('Verificação falhou: ' + result.failures.join('; '));
      process.exitCode = 1;
    }
    return;
  }

  const plan = await planWipe(cols, { expectCategories, expectItems });
  console.log(formatPlan(plan));
  if (
    (expectCategories !== undefined && expectCategories !== 19) ||
    (expectItems !== undefined && expectItems !== 155)
  ) {
    console.warn(
      '\n!!! ATENÇÃO: contagens esperadas ajustadas à mão (padrão 19 categorias / 155 itens). !!!'
    );
  }
  if (!apply) {
    console.log('\nDry-run: nada foi gravado. Use --apply para apagar.');
    if (plan.locks.length > 0) process.exitCode = 1;
    return;
  }
  if (plan.locks.length > 0) {
    console.error('\nABORTADO: há travas. Nada foi gravado.');
    process.exitCode = 1;
    return;
  }

  const result = await applyWipe(cols, plan, {
    backupDir,
    goneIds: goneItemIds,
    allowNoTransaction: opts.allowNoTransaction,
  });
  console.log(`\nBackup: ${result.backupFile}`);
  if (!result.ok) {
    console.error(
      (result.deleteError !== null
        ? 'DELETE FALHOU:\n'
        : 'VERIFICAÇÃO FALHOU:\n') +
        result.failures.map((f) => `  - ${f}`).join('\n')
    );
    for (const line of result.guidance) console.error(line);
    process.exitCode = 1;
    return;
  }
  console.log(
    `Apagado${result.transaction ? ' (em transação)' : ' (sem transação: cluster não suporta)'}.`
  );
  console.log(
    'Verificação pós-wipe: ok (t17 0/0, outras lojas, efeitos e fichas iguais).'
  );
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => disconnectDB());
