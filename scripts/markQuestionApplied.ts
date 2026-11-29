import 'dotenv/config';
import { connectDB, disconnectDB } from '../lib/db';
import { markQuestionApplied } from '../services/question.service';

/**
 * Marca dúvidas respondidas como Aplicadas (ou desfaz com --undo). Só aceita
 * dúvida em status "answered"; as outras são recusadas e listadas no fim.
 * A mudança entra no histórico como feita pela linha de comando.
 *
 *   npm run questions:apply -- <key> [<key>...]
 *   npm run questions:apply -- <key> --as jaete --note "commit abc123"
 *   npm run questions:apply -- <key> --undo
 *
 * Parâmetros:
 *   <key...>         uma ou mais chaves (obrigatório)
 *   --as <usuário>   quem consta como autor (padrão: claude)
 *   --note "texto"   anotação gravada no histórico
 *   --undo           volta de Aplicada para Respondida
 */

const flag = (args: string[], name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};

async function main() {
  const args = process.argv.slice(2);
  const actor = { username: flag(args, '--as') ?? 'claude' };
  const note = flag(args, '--note');
  const undo = args.includes('--undo');
  const valued = new Set(['--as', '--note']);
  const keys = args.filter(
    (a, i) => !a.startsWith('--') && !valued.has(args[i - 1] ?? '')
  );
  if (!keys.length) throw new Error('Informe ao menos uma chave.');

  await connectDB();
  let failed = 0;
  for (const key of keys) {
    try {
      const doc = await markQuestionApplied(key, { actor, note, undo });
      console.log(`ok   ${key} -> ${doc.status}`);
    } catch (error) {
      failed += 1;
      console.error(`FALHA ${key}: ${(error as Error).message}`);
    }
  }
  await disconnectDB();
  if (failed) process.exit(1);
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : error);
  await disconnectDB().catch(() => undefined);
  process.exit(1);
});
