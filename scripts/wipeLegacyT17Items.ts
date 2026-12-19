import 'dotenv/config';
import { runWipeScript } from './wipeLegacyRunner';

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
runWipeScript('t17');
