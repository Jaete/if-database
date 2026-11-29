import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import type { IQuestionFilters } from '../services/question.service';
import { listQuestions, getQuestion } from '../services/question.service';
import { bodyToPlainText } from '../lib/questionText';

/**
 * Lista as dúvidas do banco, uma linha por dúvida:
 *   [status] key · tipo · faixa · título
 *
 *   npm run questions:list -- --status answered
 *   npm run questions:list -- --class mago-branco --full
 *
 * Parâmetros (todos opcionais, combináveis):
 *   --status open|answered|applied
 *   --class <slug>     classe da seção (ex.: cavaleiro-das-trevas)
 *   --section <key>    seção (ex.: talentos)
 *   --band upTo10|above10|noLevel
 *   --kind decide|missingText|verify
 *   --full             imprime também o corpo em texto e a resposta
 *                      (com autor e data)
 */

const flag = (args: string[], name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  const args = process.argv.slice(2);
  const filters: IQuestionFilters = {
    status: flag(args, '--status') as IQuestionFilters['status'],
    classSlug: flag(args, '--class'),
    sectionKey: flag(args, '--section'),
    band: flag(args, '--band') as IQuestionFilters['band'],
    kind: flag(args, '--kind') as IQuestionFilters['kind'],
  };
  const full = args.includes('--full');

  await connectDB();
  const questions = await listQuestions(filters);
  for (const q of questions) {
    console.log(`[${q.status}] ${q.key} · ${q.kind} · ${q.band} · ${q.title}`);
    if (!full) continue;
    const doc = await getQuestion(q.key);
    console.log(
      bodyToPlainText(doc?.body ?? [])
        .split('\n')
        .map((l) => `    ${l}`)
        .join('\n')
    );
    if (q.answer) {
      const who = q.answeredBy ? ` (${q.answeredBy}` : '';
      const when = q.answeredAt
        ? `${who ? ', ' : ' ('}${new Date(q.answeredAt).toISOString()}`
        : '';
      const close = who || when ? ')' : '';
      console.log(`  Resposta${who}${when}${close}:`);
      console.log(
        q.answer
          .split('\n')
          .map((l) => `    ${l}`)
          .join('\n')
      );
    }
    console.log('');
  }
  console.log(`${questions.length} dúvida(s).`);
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
