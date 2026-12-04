import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { connectDB, disconnectDB } from '../lib/db';
import { listQuestions } from '../services/question.service';

/**
 * Exporta as respostas, agrupadas por seção (classe). Sem --out vai para a
 * saída padrão.
 *
 *   npm run questions:export
 *   npm run questions:export -- --status answered --format json --out r.json
 *
 * Parâmetros (opcionais):
 *   --status open|answered|applied   padrão: answered
 *   --format md|json                 padrão: md
 *   --out <arquivo>                  grava no arquivo em vez de imprimir
 */

const flag = (args: string[], name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  const args = process.argv.slice(2);
  const status = (flag(args, '--status') ?? 'answered') as
    'open' | 'answered' | 'applied';
  const format = flag(args, '--format') ?? 'md';
  const out = flag(args, '--out');
  if (format !== 'md' && format !== 'json') {
    throw new Error('Formato inválido: use md ou json.');
  }

  await connectDB();
  const questions = await listQuestions({ status });

  const rows = questions.map((q) => ({
    key: q.key,
    section: q.sectionKey,
    sectionTitle: q.sectionTitle,
    classSlug: q.classSlug ?? null,
    title: q.title,
    status: q.status,
    answer: q.answer,
    answeredBy: q.answeredBy ?? null,
    answeredAt: q.answeredAt ?? null,
  }));

  let text: string;
  if (format === 'json') {
    text = JSON.stringify(rows, null, 2);
  } else {
    const lines: string[] = [];
    let current = '';
    for (const row of rows) {
      if (row.section !== current) {
        current = row.section;
        const slug = row.classSlug ? ` (${row.classSlug})` : '';
        lines.push(`\n## ${row.sectionTitle}${slug}\n`);
      }
      const who = row.answeredBy ? ` — ${row.answeredBy}` : '';
      lines.push(`### ${row.title}\n\`${row.key}\`${who}\n\n${row.answer}\n`);
    }
    text = lines.join('\n').trim();
  }

  if (out) {
    writeFileSync(out, text + '\n');
    console.error(`${rows.length} resposta(s) gravada(s) em ${out}`);
  } else {
    console.log(text);
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
