import 'dotenv/config';
/**
 * Cria os talentos que as curadorias de espadachim, ladrão, necromante e
 * cavaleiro das trevas citam e que não existem. Dry-run por padrão; `--apply`
 * grava. Idempotente: nome ou slug já existente é pulado.
 *
 * Regra: NENHUM texto aqui foi inventado. Os talentos nascem como esqueleto
 * (sem descrição, `source: 'grant-gap'`) porque o banco inteiro (talentos,
 * `classes.talents`, `classes.features`, `archetypes.features`, raças) só traz
 * deles a menção, nunca a regra. Onde a característica de uma classe diz "ganha
 * os benefícios do talento X" isso descreve o efeito DENTRO da classe, não o
 * texto do talento, e por isso não foi copiado.
 *
 * Também normaliza duas grafias do mesmo talento existente (não há mecanismo de
 * apelido em tempo de execução, só no planejador de criação):
 *  - concessão "Foco Crítico" -> "Foco em Crítico" (talento já existente);
 *  - pré-requisito de Robustez Cadavérica "Vida Aprimorada" -> "Vida Aumentada".
 *
 * Roda com `npx tsx scripts/createGrantGapTalents2.ts [--apply]`.
 */
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../lib/db';
import TalentModel from '../db/talents/talents';
import ClassModel from '../db/classes/classes';
import { talentSlug } from '../services/talentCatalog';
import { SOURCE_TAG, CAT_COMBAT, CAT_GENERAL } from './missingTalentsPlan';

const APPLY = process.argv.includes('--apply');

interface IWanted {
  name: string;
  category: string;
  classSlug?: string;
  why: string;
}

const W = (
  name: string,
  category: string,
  why: string,
  classSlug?: string
): IWanted => ({ name, category, why, ...(classSlug ? { classSlug } : {}) });

const WANTED: IWanted[] = [
  // Espadachim
  W('Acuidade com Arma', CAT_COMBAT, 'Treino com armas do espadachim'),
  W('Crítico Aprimorado', CAT_COMBAT, 'Treino com armas; citado por 6 classes'),
  W(
    'Combate com Duas Armas',
    CAT_COMBAT,
    'Mosqueteiro (grafia do dançarino: Combater)'
  ),
  W('Fabricação de Armas', CAT_GENERAL, 'Treino de Mosqueteiro'),
  W(
    'Finta Aprimorada',
    CAT_COMBAT,
    'Treino com armas; citado também pelo ilusionista'
  ),
  W('Esquiva Inata Aprimorada', CAT_COMBAT, 'citado pelo espadachim'),
  W(
    'Técnica de Investida Extra',
    'Espadachim',
    'Técnicas de Investida',
    'espadachim'
  ),
  // Ladrão
  W('Mão Mortal', 'Ladrão', 'Asso do Baralho', 'ladrao'),
  W(
    'Disfarce Rápido',
    'Ladrão',
    'Agente: "talento de ladino Disfarce Rápido"',
    'ladrao'
  ),
  W('Proficiência em Armadura Média', CAT_COMBAT, 'Especialista em Armadura'),
  W(
    'Borda do Ladino',
    'Ladrão',
    'habilidade do ladino que cita "o talento Borda do Ladino"',
    'ladrao'
  ),
  W(
    'Golpe Arcano',
    CAT_COMBAT,
    'Asso do Baralho; citado também pelo mago negro'
  ),
  // Necromante
  W(
    'Toque de Dano',
    'Necromante',
    'pré-requisito de Cura Enfraquecida',
    'necromante'
  ),
  W(
    'Dreno de Vida',
    'Necromante',
    'pré-requisito de Devorar Essência',
    'necromante'
  ),
  W('Portador da Peste', 'Necromante', 'pré-requisito de Miasma', 'necromante'),
  W(
    'Criar Cajado',
    CAT_GENERAL,
    'Cajado Aprimorado; citado também por mago negro e mago branco'
  ),
  W(
    'Sobrevivente',
    CAT_GENERAL,
    'Vida Aumentada; "Sobrevivente da Selva" é outro talento'
  ),
  // Cavaleiro das Trevas
  W(
    'Tempestade Sombria',
    'Cavaleiro das Trevas',
    'Arsenal da Escuridão (Ferreiro das Sombras)',
    'cavaleiro-das-trevas'
  ),
];

async function main() {
  await connectDB();
  console.log(`Modo: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);
  const existing = await TalentModel.find({})
    .select('name slug')
    .lean<{ name: string; slug: string }[]>();
  const slugs = new Set(existing.map((d) => d.slug));
  let created = 0;
  for (const t of WANTED) {
    const slug = talentSlug(t.name);
    if (slugs.has(slug)) {
      console.log(`  pulado: ${t.name} (slug já existe)`);
      continue;
    }
    console.log(
      `  ${APPLY ? 'criado' : 'a criar'}: ${t.name} | ${t.category}${t.classSlug ? ` | classe ${t.classSlug}` : ' | geral'} | ${t.why}`
    );
    if (APPLY) {
      await TalentModel.updateOne(
        { slug },
        {
          $setOnInsert: {
            name: t.name,
            slug,
            category: t.category,
            source: SOURCE_TAG,
            ...(t.classSlug ? { classSlug: t.classSlug } : {}),
          },
        },
        { upsert: true }
      );
    }
    slugs.add(slug);
    created++;
  }
  console.log(`${APPLY ? 'Criados' : 'A criar'}: ${created}`);

  // Equivalências
  const db = mongoose.connection.db!;
  const grantRef = 'cat:espadachim/tecnicas-de-investida:talento-critico';
  const grant = await db
    .collection('talentgrants')
    .findOne({ ref: grantRef, 'grants.target.name': 'Foco Crítico' });
  console.log(
    `Concessão ${grantRef}: ${grant ? '"Foco Crítico" -> "Foco em Crítico" (curated)' : 'já normalizada'}`
  );
  if (grant && APPLY) {
    await db.collection('talentgrants').updateOne(
      { ref: grantRef },
      {
        $set: { 'grants.$[g].target.name': 'Foco em Crítico', curated: true },
      },
      { arrayFilters: [{ 'g.target.name': 'Foco Crítico' }] }
    );
  }
  const nec = await ClassModel.findOne({
    slug: 'necromante',
    'talents.requirement': 'talento Vida Aprimorada',
  })
    .select('slug')
    .lean();
  console.log(
    `Robustez Cadavérica: ${nec ? '"talento Vida Aprimorada" -> "talento Vida Aumentada"' : 'já normalizado'}`
  );
  if (nec && APPLY) {
    await ClassModel.updateOne(
      { slug: 'necromante' },
      { $set: { 'talents.$[t].requirement': 'talento Vida Aumentada' } },
      { arrayFilters: [{ 't.requirement': 'talento Vida Aprimorada' }] }
    );
  }
  await disconnectDB();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
