/**
 * Curadoria do Geomante, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateGeomante.ts            # dry-run (padrão)
 *   npx tsx scripts/curateGeomante.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. A célula cede ao nome da característica: "Linhas de ley" → "Linhas Ley",
 *    "Senhora das Tempestade" → "Senhora das Tempestades", "A lingua do sol e
 *    da lua" → "Língua do Sol e da Lua".
 * 2. Lista de escolha "Linhas Ley": um terreno entre os sete do texto no 2º
 *    nível e outro no 6º "e a cada 4 níveis após" (10, 14, 18).
 * 3. Lista "Resistência Vegetal" (Golpeadora Verdejante): uma imunidade entre
 *    cinco no 10º nível, outra no 12º e uma terceira no 16º.
 * 4. Lista "Talento do Avatar" (Kaiser): no nível 8 do avatar "escolha um
 *    talento" entre os três do texto.
 * 5. "Aclimatação Planar" (19): "escolhe um Plano Elemental" → `choice` de
 *    texto livre.
 * 6. Lixo da importação nos talentos de classe: as três linhas "• Nª rodada"
 *    são o texto do talento Terreno Vantajoso, e "Regras adicionais da Visão às
 *    Cegas" é uma regra de habilidade; nenhum é talento, mas apareciam como
 *    talentos selecionáveis. Voltam para o texto de onde saíram.
 * 7. Kaiser: "Forma Elemental" (sem nível) e "Nível 1/4/8/12/16/20" são as
 *    seções do Avatar Elemental, mas viraram habilidades de arquétipo sem
 *    nível (selecionáveis desde o 3º). Voltam coladas no texto do Avatar.
 *
 * O QUE NÃO FAZ (dúbio ou sem fonte no fórum, ver relatório):
 * - Terreno Favorecido, Biomas Favorecidos: a lista de terrenos ("da abaixo")
 *   não veio do tópico (só três fragmentos soltos em contentBlocks).
 * - Truques de Geomancia: a característica não tem lista nem célula na tabela.
 * - Movimento pelo Terreno, Convergência, Aspectos da Infusão Elemental: as
 *   listas "abaixo" não vieram do tópico.
 * - Repetir uma Linha Ley para "+1 adicional": a lista não repete itens.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassCatalog, IClassFeatureChoice } from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { describeSchedule } from '../lib/catalogPicks';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/** Célula da tabela → o nome da característica a que ela se refere. */
export const CELL_FIXES: Record<number, Record<string, string>> = {
  2: { 'Linhas de ley': 'Linhas Ley' },
  16: { 'Senhora das Tempestade': 'Senhora das Tempestades' },
  19: { 'A lingua do sol e da lua': 'Língua do Sol e da Lua' },
};

export const FEATURE_CHOICES: Record<string, IClassFeatureChoice> = {
  'Aclimatação Planar': { label: 'Plano elemental', freeText: true },
};

const names = (list: string[]) => list.map((name) => ({ name }));

export const CATALOGS: IClassCatalog[] = [
  {
    name: 'Linhas Ley',
    slug: 'linhas-ley',
    kind: 'habilidades',
    pickable: true,
    pickLevels: [2, 6, 10, 14, 18],
    description:
      'Terreno com o qual o geomante tem conexão mágica: +1 no nível de conjurador efetivo enquanto estiver nele. Um no 2º nível e um novo no 6º e a cada 4 níveis após (10º, 14º, 18º).',
    items: names([
      'Aquático',
      'Deserto',
      'Floresta',
      'Colinas',
      'Pântano',
      'Montanhas',
      'Planícies',
    ]),
  },
  {
    name: 'Resistência Vegetal',
    slug: 'resistencia-vegetal',
    kind: 'habilidades',
    pickable: true,
    pickLevels: [10, 12, 16],
    requiresArchetype: 'golpeadora-verdejante',
    requiresFeature: 'Resistência Vegetal',
    description:
      'Imunidade da golpeadora verdejante: uma no 10º nível, outra no 12º e uma terceira no 16º. Essas escolhas não podem ser alteradas depois de feitas.',
    items: names(['Paralisia', 'Veneno', 'Polimorfia', 'Sono', 'Atordoamento']),
  },
  {
    name: 'Talento do Avatar',
    slug: 'talento-do-avatar',
    kind: 'habilidades',
    pickable: true,
    pickLevels: [8],
    requiresArchetype: 'kaiser',
    description: 'No nível 8, o avatar elemental do kaiser recebe um talento.',
    // Nomes como estão no tópico ("Destreza Rápidas" é o que ele escreve).
    items: names([
      'Constituição Aprimorada',
      'Destreza Rápidas',
      'Vontade de Ferro',
    ]),
  },
];

const JUNK_TALENTS = [
  '• 1ª rodada',
  '• 2ª rodada',
  '• 3ª rodada',
  'Regras adicionais da Visão às Cegas',
];

/** Forma comparável: o Mongoose acrescenta `[]` vazios e `_id`, e reordena. */
function norm(value: unknown): string {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v as Record<string, unknown>)
          .filter(
            ([key, x]) =>
              key !== '_id' &&
              x !== undefined &&
              !(Array.isArray(x) && x.length === 0)
          )
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, x]) => [key, walk(x)])
      );
    }
    return v;
  };
  return JSON.stringify(walk(JSON.parse(JSON.stringify(value))));
}

function upsert(k: ICharacterClass, catalog: IClassCatalog, label: string) {
  k.catalogs = k.catalogs ?? [];
  const i = k.catalogs.findIndex((c) => c.slug === catalog.slug);
  const same = i >= 0 && norm(k.catalogs[i]) === norm(catalog);
  if (i >= 0) k.catalogs[i] = catalog;
  else k.catalogs.push(catalog);
  note(
    `${label}: lista "${catalog.name}" ${same ? 'já estava assim' : i >= 0 ? 'atualizada' : 'criada'} com ${catalog.items?.length ?? 0} itens, cronograma [${describeSchedule(catalog)}]${catalog.requiresArchetype ? `, só ${catalog.requiresArchetype}` : ''}${catalog.requiresFeature ? `, requer "${catalog.requiresFeature}"` : ''}.`
  );
  return !same;
}

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'geomante' });
  if (!doc) throw new Error('Classe "geomante" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.talents = k.talents ?? [];
  let dirty = false;
  const touched = new Set<string>();

  // 1. Células.
  for (const row of k.levels ?? []) {
    const map = CELL_FIXES[row.level];
    if (!map) continue;
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = map[o.name];
        if (!to) continue;
        note(`1. Nível ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
        dirty = true;
        touched.add('levels');
      }
    }
    row.features = (row.features ?? []).map((n) => map[n] ?? n);
  }

  // 2-4. Listas de escolha.
  CATALOGS.forEach((c, i) => {
    if (upsert(k, c, String(i + 2))) {
      dirty = true;
      touched.add('catalogs');
    }
  });

  // 5. Escolhas que não são talento.
  for (const [name, choice] of Object.entries(FEATURE_CHOICES)) {
    const feature = k.features.find((f) => f.name === name);
    if (!feature) throw new Error(`Característica "${name}" não encontrada.`);
    if (norm(feature.choice ?? null) !== norm(choice)) {
      feature.choice = choice;
      dirty = true;
      touched.add('features');
      note(`5. "${name}": escolha "${choice.label}" (texto livre).`);
    }
  }

  // 6. Lixo nos talentos de classe.
  {
    const find = (name: string) => k.talents!.find((t) => t.name === name);
    const vantajoso = k.talents.find((t) => t.name === 'Terreno Vantajoso');
    const ecos = k.features.find(
      (f) => featureKey(f.name) === featureKey('Os Ecos Dançam')
    );
    if (!vantajoso || !ecos) throw new Error('Terreno Vantajoso/Ecos ausente.');
    for (const name of JUNK_TALENTS) {
      const junk = find(name);
      if (!junk) continue;
      const text = (junk.description ?? '').trim();
      if (name.startsWith('• ')) {
        const line = `${name}: ${text}`;
        if (!(vantajoso.description ?? '').includes(line)) {
          vantajoso.description = `${vantajoso.description ?? ''}\n${line}`;
        }
        note(`6. "${name}" volta para o texto de "Terreno Vantajoso".`);
      } else {
        const block = `Regras adicionais da Visão às Cegas\n${text}`;
        if (!(ecos.description ?? '').includes(block)) {
          ecos.description = `${ecos.description ?? ''}\n\n${block}`;
        }
        note(`6. "${name}" volta para o texto de "Os Ecos Dançam".`);
      }
      k.talents = k.talents.filter((t) => t.name !== name);
      dirty = true;
      touched.add('talents').add('features');
    }
  }

  // 7. Kaiser: seções do Avatar Elemental viraram habilidades.
  {
    const kaiser = (k.archetypes ?? []).find((a) => a.slug === 'kaiser');
    if (!kaiser) throw new Error('Arquétipo kaiser não encontrado.');
    const kaiserFeatures = kaiser.features ?? [];
    const avatar = kaiserFeatures.find((f) => f.name === 'Avatar Elemental');
    if (!avatar) throw new Error('Avatar Elemental não encontrado.');
    const isSection = (f: { name: string; level?: number | null }) =>
      /^Nível \d+$/.test(f.name) || (f.name === 'Forma Elemental' && !f.level);
    const sections = kaiserFeatures.filter(isSection);
    if (sections.length > 0) {
      for (const s of sections) {
        const block = `${s.name}\n${(s.description ?? '').trim()}`;
        if (!(avatar.description ?? '').includes(block)) {
          avatar.description = `${avatar.description ?? ''}\n\n${block}`;
        }
      }
      kaiser.features = (kaiser.features ?? []).filter((f) => !isSection(f));
      note(
        `7. Kaiser: ${sections.length} seções (${sections.map((s) => s.name).join(', ')}) coladas no texto de "Avatar Elemental".`
      );
      dirty = true;
      touched.add('archetypes');
    }
  }

  // Conferência: toda célula resolve numa característica?
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/\btalentos?\b/.test(key) || /^\+\d/.test(o.name.trim())) continue;
        if (/arquetipo/.test(key)) continue;
        if (!keys.has(key)) orphans.push(`nv ${row.level}: ${o.name}`);
      }
    }
  }
  note(
    orphans.length
      ? `Conferência: células órfãs: ${orphans.join('; ')}.`
      : 'Conferência: toda célula resolve.'
  );

  console.log(`== geomante ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);
  console.log(dirty ? '\nHá mudanças.' : '\nNada a mudar: já está curada.');

  if (APPLY && dirty) {
    for (const p of touched) doc.markModified(p);
    await doc.save();
    console.log('Gravado em `classes` (geomante).');
  } else if (!APPLY) {
    console.log('(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto.
if (process.argv[1]?.endsWith('curateGeomante.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
