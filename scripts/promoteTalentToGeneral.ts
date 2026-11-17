/**
 * Promove um talento privado de uma classe a talento geral.
 *
 *   npx tsx scripts/promoteTalentToGeneral.ts --class=arqueiro --name="Tiro Preciso"
 *   npx tsx scripts/promoteTalentToGeneral.ts --class=arqueiro --name="Tiro Preciso" --apply
 *   ... --category="Talento de Combate"   # padrão: Talento de Combate
 *
 * Por que isto existe:
 *
 * Talento de classe mora dentro do documento da classe (`classes.talents`) e
 * só é oferecido a quem tem aquela classe — é essa a regra, e ela está certa
 * para talento que de fato só existe naquele contexto. O problema aparece
 * quando OUTRA classe concede o mesmo nome: a concessão aponta para um talento
 * que o personagem não alcança, e a opção simplesmente não enche. Foi o caso
 * de "Tiro Preciso", talento privado do arqueiro que o Estilo do Atirador
 * concede no nível 1 — o atirador não enxerga a lista do arqueiro.
 *
 * A correção é mover o talento para a coleção `talents` sem `classSlug`, de
 * onde as duas classes o alcançam. A concessão do dono original continua
 * funcionando, porque ela casa por nome, não por onde o talento mora.
 *
 * O texto é preservado: `requirement` do talento de classe vira
 * `prerequisites` do geral, que é o campo equivalente do outro modelo.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import TalentModel from '../db/talents/talents';
import type ICharacterClass from '../db/classes/class.d';
import { talentSlug } from '../services/talentCatalog';
import { CAT_COMBAT } from './missingTalentsPlan';

const APPLY = process.argv.includes('--apply');
const arg = (flag: string) =>
  process.argv.find((a) => a.startsWith(`--${flag}=`))?.slice(flag.length + 3);

const CLASS_SLUG = arg('class');
const CATEGORY = arg('category') ?? CAT_COMBAT;
/** Vários nomes de uma vez: --name="A, B". */
const NAMES = (arg('name') ?? '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

/** A marca de origem, para dar para separar do que veio do tópico. */
const SOURCE_TAG = 'promoted-from-class';

async function main() {
  if (!CLASS_SLUG || NAMES.length === 0) {
    throw new Error(
      'Uso: --class=<slug> --name="Nome do Talento" [--category="..."] [--apply]'
    );
  }
  await connectDB();
  const doc = await ClassModel.findOne({ slug: CLASS_SLUG });
  if (!doc) throw new Error(`Classe "${CLASS_SLUG}" não existe.`);
  const k = doc as unknown as ICharacterClass;

  let touched = false;
  for (const name of NAMES) {
    const slug = talentSlug(name);
    const existing = await TalentModel.findOne({ slug });
    const inClass = (k.talents ?? []).find((t) => t.name === name);

    if (!inClass && existing && !existing.classSlug) {
      console.log(`  "${name}": já é geral e já saiu da classe. Nada a fazer.`);
      continue;
    }
    if (!inClass) {
      console.log(
        `  AVISO: "${name}" não está na lista de talentos de ${CLASS_SLUG}.`
      );
      continue;
    }
    if (existing) {
      // Já existe um geral com esse slug: promover criaria ambiguidade sobre
      // qual texto vale. Quem decide isso é uma pessoa, não este script.
      console.log(
        `  PULADO: já existe um talento geral "${existing.name}" (slug ${slug}).` +
          ` Reconcilie à mão antes de promover o de ${CLASS_SLUG}.`
      );
      continue;
    }

    console.log(`  "${name}": talento de ${CLASS_SLUG} → geral`);
    console.log(`      categoria: ${CATEGORY}`);
    if (inClass.requirement)
      console.log(`      pré-requisito preservado: "${inClass.requirement}"`);
    if (inClass.stackable != null)
      console.log(`      stackable preservado: ${inClass.stackable}`);
    console.log(
      `      descrição: ${(inClass.description ?? '').length} caracteres`
    );

    if (APPLY) {
      await TalentModel.create({
        name,
        slug,
        category: CATEGORY,
        source: SOURCE_TAG,
        ...(inClass.requirement ? { prerequisites: inClass.requirement } : {}),
        ...(inClass.description ? { description: inClass.description } : {}),
        ...(inClass.stackable != null ? { stackable: inClass.stackable } : {}),
      });
      k.talents = (k.talents ?? []).filter((t) => t.name !== name);
      touched = true;
    }
  }

  if (APPLY && touched) {
    doc.markModified('talents');
    await doc.save();
    console.log(
      '\n✅ Gravado: talento criado em `talents` e tirado da classe.'
    );
  } else if (APPLY) {
    console.log('\nNada foi gravado: não havia o que promover.');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
