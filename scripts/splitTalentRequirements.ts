/**
 * Tira do NOME do talento de classe o pré-requisito que o parser deixou colado
 * nele, e o põe em `requirement`, onde a ficha o lê.
 *
 *   npx tsx scripts/splitTalentRequirements.ts                  # dry-run
 *   npx tsx scripts/splitTalentRequirements.ts --class=arqueiro # uma classe
 *   npx tsx scripts/splitTalentRequirements.ts --apply
 *
 * O tópico do fórum escreve "Interceptar Flecha (requer Arqueiro 4)". A
 * importação guardou isso inteiro como nome e deixou `requirement` vazio, e aí
 * nada trava: a trava de pré-requisito (`lib/talentPrerequisite.ts`) e o corte
 * por nível de classe (`lib/talentRequirement.ts`) leem `requirement`, não o
 * nome. O talento aparecia escolhível em qualquer nível, com o requisito
 * visível só como enfeite no próprio nome.
 *
 * O asterisco do arqueiro ("Disparo Enredante *") é outra notação do tópico:
 * marca talento que não se combina com outro marcado. Não é pré-requisito, não
 * trava escolha nenhuma (é restrição de uso em combate), então sai do nome e
 * vira uma linha no texto — senão o nome na ficha carregaria um símbolo cuja
 * legenda mora na descrição de outra característica.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';

const APPLY = process.argv.includes('--apply');
const ONLY = process.argv
  .find((a) => a.startsWith('--class='))
  ?.slice('--class='.length);

/** "Nome (requer X)", "Nome (Requer: X)", "Nome * (Requer X)". */
const GLUED =
  /^(.*?)\s*(\*)?\s*\(\s*requer(?:ido|e|imento|:)?\s*:?\s*(.+?)\s*\)\s*$/i;

const STAR_NOTE =
  'Combinação: este talento não pode ser combinado com outro talento de arquearia marcado da mesma forma, e só pode ser usado uma vez por rodada.';

interface IChange {
  classSlug: string;
  before: string;
  name: string;
  requirement: string;
  starred: boolean;
}

async function main() {
  await connectDB();
  const classes = await ClassModel.find(ONLY ? { slug: ONLY } : {});
  if (ONLY && classes.length === 0)
    throw new Error(`Classe "${ONLY}" não existe.`);

  const changes: IChange[] = [];
  const skipped: string[] = [];

  for (const doc of classes) {
    const k = doc as unknown as ICharacterClass;
    let touched = false;
    for (const talent of k.talents ?? []) {
      const m = GLUED.exec(talent.name);
      if (!m) continue;
      const [, rawName, star, requirement] = m;
      const name = rawName.trim();
      if (!name) continue;
      // Já existe `requirement` diferente? É dado curado à mão: não sobrescrever.
      if (talent.requirement && talent.requirement.trim() !== requirement) {
        skipped.push(
          `${k.slug}: "${talent.name}" já tem requirement "${talent.requirement}"`
        );
        continue;
      }
      changes.push({
        classSlug: k.slug,
        before: talent.name,
        name,
        requirement,
        starred: !!star,
      });
      talent.name = name;
      talent.requirement = requirement;
      if (star && !(talent.description ?? '').includes(STAR_NOTE)) {
        talent.description = talent.description
          ? `${talent.description}\n\n${STAR_NOTE}`
          : STAR_NOTE;
      }
      touched = true;
    }
    if (touched && APPLY) {
      doc.markModified('talents');
      await doc.save();
    }
  }

  if (changes.length === 0) {
    console.log('Nada a mudar: nenhum pré-requisito colado no nome.');
  } else {
    let current = '';
    for (const c of changes) {
      if (c.classSlug !== current) {
        current = c.classSlug;
        console.log(`\n== ${current} ==`);
      }
      console.log(`  "${c.before}"`);
      console.log(
        `    → nome: "${c.name}" | requirement: "${c.requirement}"${c.starred ? ' | + nota de combinação' : ''}`
      );
    }
    console.log(`\nTotal: ${changes.length} talento(s).`);
  }
  for (const s of skipped) console.log(`  (pulado) ${s}`);

  console.log(
    APPLY && changes.length > 0
      ? '\n✅ Gravado em `classes`.'
      : '\n(dry-run: nada foi gravado. Rode com --apply para gravar.)'
  );
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
