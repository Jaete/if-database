import 'dotenv/config';
import os from 'node:os';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';
import { goneItemIds } from '../services/sheetEquipment';
import { parseArgs, type IWipeArgs } from './wipeLegacyT17Args';
import {
  applyRestore,
  applyWipe,
  formatPlan,
  planRestore,
  planWipe,
  SHOP_DEFAULT_EXPECTED,
  type IWipeCollections,
} from '../services/itemLegacyWipe';

/**
 * Shared CLI of the two wipe entry points (`wipeLegacyT17Items.ts` and
 * `wipeForumShops.ts`). Never imported by app code.
 */

export type WipeMode = 't17' | 'shops';

export async function runWipeCli(argv: string[], mode: WipeMode) {
  const parsed = parseArgs(argv);
  if (!parsed.ok) {
    console.error(parsed.message);
    process.exit(2);
  }
  const opts = parsed.opts;
  const shopsMode = mode === 'shops';
  if (!shopsMode && opts.shops) {
    console.error('--shops não vale aqui: use `npm run wipe:shops`.');
    process.exit(2);
  }
  if (shopsMode && !opts.restoreFile) {
    if (!opts.shops) {
      console.error(
        'Informe as lojas: --shops t18,t20,t24,t53 (nunca há padrão amplo).'
      );
      process.exit(2);
    }
    if (opts.expectCategories !== undefined || opts.expectItems !== undefined) {
      console.error(
        'Use --expect-<loja>-categories / --expect-<loja>-items por loja.'
      );
      process.exit(2);
    }
  }
  await main(opts, shopsMode);
}

async function main(opts: IWipeArgs, shopsMode: boolean) {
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

  const plan = await planWipe(cols, {
    expectCategories,
    expectItems,
    shops: shopsMode ? opts.shops : undefined,
    expectShops: opts.expectShops,
  });
  console.log(formatPlan(plan));
  if (shopsMode) {
    for (const [topic, over] of Object.entries(opts.expectShops ?? {})) {
      const base = SHOP_DEFAULT_EXPECTED[topic];
      if (
        !base ||
        (over.categories !== undefined &&
          over.categories !== base.categories) ||
        (over.items !== undefined && over.items !== base.items)
      ) {
        console.warn(
          `\n!!! ATENÇÃO: contagens de ${topic} ajustadas à mão (padrão ${base ? `${base.categories} categorias / ${base.items} itens` : 'nenhum'}). !!!`
        );
      }
    }
  } else if (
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
    `Verificação pós-wipe: ok (${shopsMode ? opts.shops!.join(', ') : 't17'} 0/0, outras lojas, efeitos e fichas iguais).`
  );
}

export function runWipeScript(mode: WipeMode) {
  runWipeCli(process.argv.slice(2), mode)
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    })
    .finally(() => disconnectDB());
}
