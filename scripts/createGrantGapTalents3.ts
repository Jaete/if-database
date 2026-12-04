import 'dotenv/config';
/**
 * Cria os talentos que as curadorias de druida, mago branco, guerreiros e monge
 * citam e que não existem. Dry-run por padrão; `--apply` grava. Idempotente:
 * slug já existente é pulado.
 *
 * Regra: texto só entra quando está escrito em algum lugar do banco. Os de
 * `text` abaixo vieram das características do mago branco (nível 6), que são
 * talentos-opção parados como característica; a característica continua lá. Os
 * demais nascem como esqueleto (sem descrição, `source: 'grant-gap'`): o banco
 * só traz deles a menção ("ganha X como talento bônus"), que descreve o efeito
 * dentro da classe e não a regra do talento.
 *
 * Não criados de propósito (ver relatório do commit):
 *  - Usar Arma Finesse = Acuidade com Arma (já existe);
 *  - Luta com Duas Armas = Combate com Duas Armas (já existe);
 *  - Ataque Desarmado Aprimorado = Golpe Desarmado Aprimorado (criado aqui);
 *  - Soco Atordoante = Punho Atordoante (criado aqui, nome mais citado);
 *  - Tiro Preciso, Magia Potencializada e Magia Maximizada já existem (esses
 *    dois como "(Metamágica)");
 *  - Golpe Meteoro é a técnica de blitz "Impacto Meteoro", não um talento.
 *
 * Também normaliza a grafia da concessão do mago branco "Conjuradora Agarrada"
 * para "Conjurador Agarrado", nome da característica/talento.
 *
 * Roda com `npx tsx scripts/createGrantGapTalents3.ts [--apply]`.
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
  why: string;
  /** Texto copiado do banco; ausente = esqueleto. */
  text?: { fromFeature: string };
}

const W = (
  name: string,
  category: string,
  why: string,
  fromFeature?: string
): IWanted => ({
  name,
  category,
  why,
  ...(fromFeature ? { text: { fromFeature } } : {}),
});

const WANTED: IWanted[] = [
  // Druida
  W('Coração de Inseto', CAT_GENERAL, 'Controlador de Enxames'),
  // Mago branco (texto das características do nível 6)
  W(
    'Conjuração em Combate',
    CAT_GENERAL,
    'Conjuradora Focada',
    'Conjuração em Combate'
  ),
  W(
    'Conjurador Agarrado',
    CAT_GENERAL,
    'Conjuradora Focada (alternativa)',
    'Conjurador Agarrado'
  ),
  W(
    'Concentração Incomum',
    CAT_GENERAL,
    'Conjuradora Focada (alternativa)',
    'Concentração Incomum'
  ),
  W('Penetração Mágica', CAT_GENERAL, 'Aprimoramentos de Magia Branca'),
  W('Foco em Magia', CAT_GENERAL, 'Talento de Mago Branco; muitos pré-req.'),
  W('Magia Sem Gestos', CAT_GENERAL, 'Talento de Mago Branco'),
  // Guerreiros (estilos de gladiador e pré-requisitos)
  W('Desarmar Aprimorado', CAT_COMBAT, 'Estilo Técnico'),
  W('Proficiência em Armas Exóticas', CAT_COMBAT, 'Estilo Exótico'),
  W('Costas Fortes', CAT_COMBAT, 'pré-requisito de talento de guerreiro'),
  W('Disruptivo', CAT_COMBAT, 'pré-requisito de talento de guerreiro'),
  W('Foco em Arma', CAT_COMBAT, 'Estilos de gladiador'),
  W('Foco em Escudo', CAT_COMBAT, 'Estilo Lâmina e Escudo'),
  W('Ficar Firme', CAT_COMBAT, 'Estilo Guerreiro-Besta'),
  W('Golpe com Escudo Aprimorado', CAT_COMBAT, 'Estilo Lâmina e Escudo'),
  W('Luta com Duas Armas Aprimorada', CAT_COMBAT, 'Estilo Dupla Lâmina'),
  W('Golpe Duplo', CAT_COMBAT, 'Estilo Dupla Lâmina (≠ característica do 20º)'),
  W('Exibição Cativante', CAT_COMBAT, 'Estilos Carrasco e Exótico'),
  W('Cortar', CAT_COMBAT, 'Estilo Carrasco'),
  W('Destreza em Armas', CAT_COMBAT, 'Estilo Rede e Tridente'),
  W('Atropelar Aprimorado', CAT_COMBAT, 'Estilo Técnico'),
  W('Avançar', CAT_COMBAT, 'Estilo Técnico'),
  W('Aprimoramento em Agarrar', CAT_COMBAT, 'Estilo Técnico'),
  W('Ágil', CAT_COMBAT, 'Gladiador (níveis 15 e 17)'),
  W('Crítico Sangrante', CAT_COMBAT, 'Gladiador (nível 15)'),
  W('Crítico Cansativo', CAT_COMBAT, 'Gladiador (nível 18)'),
  W(
    'Ataque Penetrante',
    CAT_COMBAT,
    'Guerreiro; pré-req. de Ataque Penetrante Maior'
  ),
  // Monge
  W('Golpe Desarmado Aprimorado', CAT_COMBAT, 'Artes Marciais'),
  W('Punho Atordoante', CAT_COMBAT, 'Sabedoria Marcial; Estilo Dragão'),
];

async function main() {
  await connectDB();
  console.log(`Modo: ${APPLY ? 'APPLY' : 'DRY-RUN'}`);
  const existing = await TalentModel.find({})
    .select('name slug')
    .lean<{ name: string; slug: string }[]>();
  const slugs = new Set(existing.map((d) => d.slug));
  const mb = await ClassModel.findOne({ slug: 'mago-branco' })
    .select('features')
    .lean<{ features: { name: string; description?: string }[] }>();
  let created = 0;
  for (const t of WANTED) {
    const slug = talentSlug(t.name);
    if (slugs.has(slug)) {
      console.log(`  pulado: ${t.name} (slug já existe)`);
      continue;
    }
    let description: string | undefined;
    if (t.text) {
      description = mb?.features.find(
        (f) => f.name === t.text!.fromFeature
      )?.description;
      if (!description)
        throw new Error(`Característica "${t.text.fromFeature}" sem texto.`);
    }
    console.log(
      `  ${APPLY ? 'criado' : 'a criar'}: ${t.name} | ${t.category} | geral | ${t.why} | ${description ? `texto (${description.length} car., mago-branco)` : 'esqueleto'}`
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
            ...(description ? { description } : {}),
          },
        },
        { upsert: true }
      );
    }
    slugs.add(slug);
    created++;
  }
  console.log(`${APPLY ? 'Criados' : 'A criar'}: ${created}`);

  // Equivalência de grafia na concessão do mago branco.
  const db = mongoose.connection.db!;
  const ref = 'feature:mago-branco:conjuradora-focada';
  const grant = await db.collection('talentgrants').findOne({ ref });
  const names: string[] = grant?.grants?.[0]?.fallback?.names ?? [];
  const idx = names.indexOf('Conjuradora Agarrada');
  console.log(
    `Concessão ${ref}: ${idx >= 0 ? '"Conjuradora Agarrada" -> "Conjurador Agarrado" (curated)' : 'já normalizada'}`
  );
  if (idx >= 0 && APPLY) {
    await db.collection('talentgrants').updateOne(
      { ref },
      {
        $set: {
          'grants.0.fallback.names.$[n]': 'Conjurador Agarrado',
          curated: true,
        },
      },
      { arrayFilters: [{ n: 'Conjuradora Agarrada' }] }
    );
  }
  await disconnectDB();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
