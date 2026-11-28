/**
 * Curadoria do Necromante, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateNecromante.ts            # dry-run (padrão)
 *   npx tsx scripts/curateNecromante.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. Célula do nível 8 "Enganar Morte" → "Enganar a Morte": a CÉLULA cede, o
 *    nome da característica é o endereço estável da concessão (sem isso a
 *    característica entrava na ficha sem descrição).
 * 2. "Comandante Ósseo": o texto manda escolher o comandante entre Guerreiro,
 *    Ladino, Atirador ou Mago, então a característica ganha `choice` (nível 1
 *    só passa pela criação, que lê esse campo das concessões automáticas).
 *
 * O QUE NÃO FAZ (dúbio no fórum, fica como está, ver relatório):
 * - As células "(escolha 2)" dos níveis 7, 11 e 14 ("Mente Clara ou Aura do
 *   medo (escolha 2)" etc.): o `choice` guarda um valor só e o motor de nível
 *   abre escolha de UM; a leitura "2 entre as 3 habilidades do nível" não está
 *   escrita em lugar nenhum. As três ficam intocadas.
 * - Pré-requisitos sem alvo ("Toque de Dano", "Dreno de Vida", "Portador da
 *   Peste", "Criar Cajado", "Vida Aprimorada"): não existem no fórum.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassFeatureChoice } from '../db/classes/class.d';

const APPLY = process.argv.includes('--apply');

/** Célula da tabela → o nome da característica a que ela se refere. */
export const CELL_FIXES: Record<string, string> = {
  'Enganar Morte': 'Enganar a Morte',
};

/** Escolhas que não são talento (texto do fórum, nível 1). */
export const FEATURE_CHOICES: Record<string, IClassFeatureChoice> = {
  'Comandante Ósseo': {
    label: 'Comandante ósseo',
    options: ['Guerreiro', 'Ladino', 'Atirador', 'Mago'],
  },
};

const changes: string[] = [];
const note = (s: string) => changes.push(s);

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'necromante' });
  if (!doc) throw new Error('Classe "necromante" não existe.');
  const k = doc as unknown as ICharacterClass;

  // 1. Células da tabela.
  for (const lvl of k.levels ?? []) {
    const cells = lvl.features ?? [];
    if (!cells.some((c) => c in CELL_FIXES)) continue;
    const fixed = cells.map((c) => CELL_FIXES[c] ?? c);
    note(
      `Tabela nv ${lvl.level}: [${cells.join(' | ')}] → [${fixed.join(' | ')}].`
    );
    lvl.features = fixed;
    // `grants` espelha `features` (aqui, uma opção por concessão).
    for (const grant of lvl.grants ?? []) {
      for (const option of grant.options) {
        if (option.name in CELL_FIXES) option.name = CELL_FIXES[option.name];
      }
    }
  }

  // 2. Escolhas que não são talento.
  for (const [name, choice] of Object.entries(FEATURE_CHOICES)) {
    const feature = (k.features ?? []).find((f) => f.name === name);
    if (!feature) throw new Error(`Característica "${name}" não encontrada.`);
    if (JSON.stringify(feature.choice ?? null) !== JSON.stringify(choice)) {
      feature.choice = choice;
      note(
        `"${name}": escolha "${choice.label}" com ${choice.options?.length ?? 0} opção(ões).`
      );
    }
  }

  console.log(
    changes.length === 0
      ? 'Nada a mudar: a classe já está curada.'
      : changes.map((c) => `• ${c}`).join('\n')
  );

  if (!APPLY) {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  } else if (changes.length > 0) {
    doc.markModified('features');
    doc.markModified('levels');
    await doc.save();
    console.log('\nGravado em `classes` (necromante).');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto, para o teste importar as constantes.
if (process.argv[1]?.endsWith('curateNecromante.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
