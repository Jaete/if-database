import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectDB, disconnectDB } from '../lib/db';
import type { IQuestionSource } from '../db/questions/question';
import { upsertQuestionsFromSource } from '../services/question.service';

/**
 * Carrega as dúvidas do JSON canônico no banco (coleção `questions`).
 * Idempotente: dúvida nova entra aberta; existente só recebe conteúdo e seção,
 * e só se mudou. NUNCA toca resposta, status nem autores.
 * Dry-run por padrão; o corpo de cada dúvida é validado pelo parser de
 * whitelist mesmo sem --apply.
 *
 *   npm run questions:seed
 *   npm run questions:seed -- --apply
 *   npm run questions:seed -- --apply --archive-missing
 *   npm run questions:seed -- --file outro.json
 *
 * Parâmetros:
 *   --apply            grava (sem ele só relata)
 *   --archive-missing  marca como arquivada a dúvida que sumiu da fonte
 *                      (nunca apaga)
 *   --file <caminho>   fonte alternativa (padrão: scripts/data/questions.json)
 */

const DEFAULT_FILE = 'scripts/data/questions.json';

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const archiveMissing = args.includes('--archive-missing');
  const fileIndex = args.indexOf('--file');
  const file = resolve(
    process.cwd(),
    fileIndex >= 0 && args[fileIndex + 1] ? args[fileIndex + 1] : DEFAULT_FILE
  );
  const data = JSON.parse(readFileSync(file, 'utf8')) as IQuestionSource;

  await connectDB();
  const report = await upsertQuestionsFromSource(data, {
    apply,
    archiveMissing,
  });

  console.log(`Fonte: ${file} (${data.questions.length} dúvidas)`);
  console.log(apply ? 'Modo: GRAVANDO\n' : 'Modo: simulação (use --apply)\n');
  console.log(
    `${report.added.length} novos, ${report.changed.length} alterados, ` +
      `${report.unchanged} inalterados, ${report.missing.length} ausentes da fonte`
  );
  for (const key of report.added) console.log(`  + ${key}`);
  for (const { key, hadAnswer } of report.changed) {
    console.log(
      `  ~ ${key}${hadAnswer ? '  (ALTERADO COM RESPOSTA JÁ DADA)' : ''}`
    );
  }
  for (const key of report.missing) {
    console.log(
      `  - ${key}${report.archived.includes(key) ? '  (arquivada)' : ''}`
    );
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
