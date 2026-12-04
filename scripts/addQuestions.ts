import 'dotenv/config';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { connectDB, disconnectDB } from '../lib/db';
import type {
  IQuestionSource,
  IQuestionSourceItem,
  IQuestionSourceSection,
} from '../db/questions/question';
import {
  buildQuestionContents,
  upsertQuestionsFromSource,
} from '../services/question.service';

/**
 * Acrescenta dúvidas novas ao JSON canônico e ao banco.
 * O arquivo de entrada tem o mesmo formato do JSON canônico:
 *   { "sections"?: [...], "questions": [{ key, sectionKey, kind, band,
 *     alsoAbove10, title, bodyHtml, table?, order? }] }
 * `order` ausente = depois da última dúvida da seção. Seção nova precisa vir
 * em `sections`. Recusa chave que já existe com título diferente, salvo
 * --update (que troca o conteúdo da existente; resposta e status ficam).
 * Dry-run por padrão: sem --apply nem o JSON nem o banco são alterados.
 *
 *   npm run questions:add -- novas.json
 *   npm run questions:add -- novas.json --apply
 *   npm run questions:add -- novas.json --apply --update
 *
 * Parâmetros:
 *   <arquivo.json>  dúvidas a acrescentar (obrigatório)
 *   --apply         grava o JSON canônico e faz o upsert no banco
 *   --update        permite trocar o título de uma chave existente
 */

const CANONICAL = 'scripts/data/questions.json';

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes('--apply');
  const update = args.includes('--update');
  const input = args.find((a) => !a.startsWith('--'));
  if (!input) throw new Error('Informe o arquivo JSON com as dúvidas novas.');

  const canonicalPath = resolve(process.cwd(), CANONICAL);
  const canonical = JSON.parse(
    readFileSync(canonicalPath, 'utf8')
  ) as IQuestionSource;
  const incoming = JSON.parse(
    readFileSync(resolve(process.cwd(), input), 'utf8')
  ) as {
    sections?: IQuestionSourceSection[];
    questions: Partial<IQuestionSourceItem>[];
  };

  const sections = [...canonical.sections];
  for (const section of incoming.sections ?? []) {
    if (!sections.some((s) => s.key === section.key)) sections.push(section);
  }
  const questions = [...canonical.questions];
  for (const raw of incoming.questions) {
    const found = questions.findIndex((q) => q.key === raw.key);
    if (found >= 0) {
      if (questions[found].title !== raw.title && !update) {
        throw new Error(
          `A chave ${raw.key} já existe com outro título (use --update).`
        );
      }
      questions[found] = {
        ...questions[found],
        ...raw,
      } as IQuestionSourceItem;
      continue;
    }
    const last = Math.max(
      -1,
      ...questions
        .filter((q) => q.sectionKey === raw.sectionKey)
        .map((q) => q.order)
    );
    questions.push({
      alsoAbove10: false,
      order: last + 1,
      ...raw,
    } as IQuestionSourceItem);
  }
  const merged: IQuestionSource = { sections, questions };
  // Valida tudo (chaves, seções, corpo) antes de gravar qualquer coisa.
  buildQuestionContents(merged);

  const added = questions.length - canonical.questions.length;
  console.log(`${added} dúvida(s) nova(s) na fonte.`);
  if (apply) {
    writeFileSync(canonicalPath, JSON.stringify(merged, null, 2) + '\n');
    console.log(`Gravado: ${canonicalPath}`);
  }
  await connectDB();
  const report = await upsertQuestionsFromSource(merged, { apply });
  console.log(apply ? 'Banco: gravado.' : 'Banco: simulação (use --apply).');
  console.log(
    `${report.added.length} novos, ${report.changed.length} alterados, ` +
      `${report.unchanged} inalterados`
  );
  for (const key of report.added) console.log(`  + ${key}`);
  for (const { key, hadAnswer } of report.changed) {
    console.log(`  ~ ${key}${hadAnswer ? '  (COM RESPOSTA JÁ DADA)' : ''}`);
  }
  await disconnectDB();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
