/**
 * Converte o texto de itens das fichas antigas em itens do catálogo.
 * Dry-run por padrão; só grava com `--apply`. Antes de gravar, salva o
 * `equipment` de cada ficha alterada em JSON fora do banco.
 * `npm run apply:legacyitems [-- --apply]`
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { convertAll } from '../services/legacyItemsConvert';

const SCRATCH =
  '/tmp/claude-1000/-home-jaete-Projetos-if-database/018e3410-0a30-40fa-a5e2-34fe8cb48490/scratchpad';

async function main() {
  const apply = process.argv.includes('--apply');
  const backups: unknown[] = [];
  const file = path.join(
    SCRATCH,
    `legacy-items-backup-${new Date().toISOString().slice(0, 10)}.json`
  );
  const reports = await convertAll({
    apply,
    onBackup: (raw) => {
      backups.push({
        _id: String(raw._id),
        name: raw.name,
        updatedAt: raw.updatedAt ?? null,
        equipment: raw.equipment ?? null,
      });
      // Gravado antes da escrita da ficha, a cada ficha.
      fs.mkdirSync(SCRATCH, { recursive: true });
      fs.writeFileSync(file, JSON.stringify(backups, null, 2));
    },
  });

  console.log(apply ? 'MODO: APLICAR' : 'MODO: dry-run (nada gravado)');
  let changed = 0;
  for (const r of reports) {
    if (
      !r.changed &&
      !r.applied.length &&
      !r.alreadyThere.length &&
      !r.skipped.length &&
      !r.error
    ) {
      continue;
    }
    if (r.changed) changed += 1;
    console.log(`\n## ${r.name} (${r.playerId}) [${r.status}]`);
    if (r.error) console.log(`  ERRO: ${r.error}`);
    for (const l of r.applied) console.log(`  + ${l}`);
    for (const l of r.alreadyThere) console.log(`  = já na ficha: ${l}`);
    for (const l of r.skipped) console.log(`  ! mantido no texto: ${l}`);
    if (r.notes.length) console.log(`  Anotações: ${r.notes.length} linha(s)`);
  }
  console.log(`\nFichas ${apply ? 'alteradas' : 'a alterar'}: ${changed}`);
  if (apply && backups.length) console.log(`Backup: ${file}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
