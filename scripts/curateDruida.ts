/**
 * Curadoria do Druida, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateDruida.ts            # dry-run (padrão)
 *   npx tsx scripts/curateDruida.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. Célula do nível 6 "Passo Sem Rastro" → "Passo Sem Rastros": a CÉLULA cede,
 *    o nome da característica é o endereço estável da concessão.
 * 2. Lista de escolha "Terrenos Favorecidos" (lida da lista dentro de "Terreno
 *    Favorecido"): um terreno no 6º nível e um adicional no 7º e a cada quatro
 *    níveis (7, 11, 15, 19). O cronograma é gravado à mão porque a leitura
 *    automática do texto erra o passo (6, 10, 14, 18). "Planos (escolha um,
 *    exceto o Plano Material)" vira texto livre "Plano: …".
 * 3. Lista "Terreno (Druida do Terreno)": o arquétipo "deve escolher um dos
 *    seguintes tipos de terreno" (nível 3, lista dentro da habilidade Terreno).
 * 4. Lista "Passos pelo Terreno" (Druida do Terreno): "No 13º nível e a cada 3
 *    níveis de druida adicionais ganha uma das seguintes habilidades" (13, 16,
 *    19), só para quem tem a habilidade de arquétipo Passo pelo Terreno.
 * 5. "Terreno Natal" (nível 20): "escolhe uma área específica" → `choice` de
 *    texto livre.
 * As listas dentro dos textos ficam intactas (nada é cortado).
 *
 * O QUE NÃO FAZ (dúbio ou sem suporte, ver relatório):
 * - "Talentos Druídicos": a tabela põe a célula no nível 2, o texto diz "a
 *   partir do 6º nível e a cada dois níveis". O motor já lê o texto (6, 8…20).
 * - "Maestria no Terreno" (16) e níveis 16/19 do Passo pelo Terreno: a tabela
 *   não tem vaga de habilidade de arquétipo ali.
 * - Familiar Fecundo (escolha do familiar): `choice` só existe em características
 *   de classe, não em habilidades de arquétipo.
 * - "Coração de Inseto" (talento concedido por Amizades Marginais): não existe.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type {
  IClassCatalog,
  IClassCatalogItem,
  IClassFeatureChoice,
} from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { describeSchedule } from '../lib/catalogPicks';
import { splitInlineList } from '../lib/inlineCatalog';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/** Célula da tabela → o nome da característica a que ela se refere. */
export const CELL_FIXES: Record<number, Record<string, string>> = {
  6: { 'Passo Sem Rastro': 'Passo Sem Rastros' },
};

export const FEATURE_CHOICES: Record<string, IClassFeatureChoice> = {
  'Terreno Natal': { label: 'Terreno natal', freeText: true },
};

/** "Frio (gelo, geleiras)" → { name: 'Frio', description: 'Gelo, geleiras.' } */
export function parseTerrainLines(
  block: string,
  skip: readonly string[] = []
): IClassCatalogItem[] {
  const items: IClassCatalogItem[] = [];
  for (const raw of block.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const m = /^([^(]+?)\s*(?:\((.*)\))?\s*$/.exec(line);
    if (!m) throw new Error(`Linha de terreno ilegível: "${line}".`);
    const name = m[1].trim();
    if (skip.includes(name)) continue;
    const detail = (m[2] ?? '').trim();
    items.push({
      name,
      ...(detail
        ? {
            description: `${detail[0].toUpperCase()}${detail.slice(1)}.`,
          }
        : {}),
    });
  }
  return items;
}

const FAVORED = {
  name: 'Terrenos Favorecidos',
  slug: 'terrenos-favorecidos',
  kind: 'habilidades' as const,
  pickable: true,
  pickLevels: [6, 7, 11, 15, 19],
  freeTextLabel: 'Plano',
  description:
    'Terreno favorecido do druida: um no 6º nível e um adicional no 7º e a cada quatro níveis de druida subsequentes (11º, 15º, 19º). Em "Planos", escolha um, exceto o Plano Material.',
};

const ARCH_TERRAIN = {
  name: 'Terreno (Druida do Terreno)',
  slug: 'terreno-do-druida-do-terreno',
  kind: 'habilidades' as const,
  pickable: true,
  pickLevels: [3],
  requiresArchetype: 'druida-do-terreno',
  description:
    'Tipo de terreno que o druida do terreno escolhe; afeta a habilidade Terreno Predileto e outras habilidades de classe.',
};

const STEPS = {
  name: 'Passos pelo Terreno',
  slug: 'passos-pelo-terreno',
  kind: 'habilidades' as const,
  pickable: true,
  pickLevels: [13, 16, 19],
  requiresArchetype: 'druida-do-terreno',
  requiresFeature: 'Passo pelo Terreno',
  description:
    'No 13º nível e a cada 3 níveis de druida adicionais, o druida do terreno ganha uma destas habilidades.',
};
const STEP_NAMES = [
  'Andar pela Cinza',
  'Andar no Gelo',
  'Andar no Pântano',
  'Caminhante dos Ventos',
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
  const doc = await ClassModel.findOne({ slug: 'druida' });
  if (!doc) throw new Error('Classe "druida" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  let dirty = false;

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
      }
    }
    row.features = (row.features ?? []).map((n) => map[n] ?? n);
  }

  const featureText = (name: string, archetype?: string) => {
    const list = archetype
      ? (k.archetypes ?? []).find((a) => a.slug === archetype)?.features
      : k.features;
    const f = (list ?? []).find((x) => featureKey(x.name) === featureKey(name));
    if (!f?.description) throw new Error(`Sem texto para "${name}".`);
    return f.description;
  };

  // 2. Terrenos favorecidos.
  {
    const text = featureText('Terreno Favorecido');
    const at = text.indexOf('Terrenos Favorecidos\n');
    if (at < 0) throw new Error('Lista de terrenos favorecidos não achada.');
    const items = parseTerrainLines(
      text.slice(at + 'Terrenos Favorecidos\n'.length),
      ['Planos']
    );
    dirty = upsert(k, { ...FAVORED, items }, '2') || dirty;
  }

  // 3. Terreno do Druida do Terreno.
  {
    const text = featureText('Terreno', 'druida-do-terreno');
    const m = /seguintes tipos de terreno[^\n]*:\n/.exec(text);
    if (!m) throw new Error('Lista de terrenos do arquétipo não achada.');
    const items = parseTerrainLines(text.slice(m.index + m[0].length));
    dirty = upsert(k, { ...ARCH_TERRAIN, items }, '3') || dirty;
  }

  // 4. Passos pelo Terreno.
  {
    const text = featureText('Passo pelo Terreno', 'druida-do-terreno');
    const split = splitInlineList(text, STEP_NAMES);
    if (split.missing.length > 0) {
      throw new Error(`Passos não achados: ${split.missing.join(', ')}.`);
    }
    const items = split.items.map((i) => ({
      name: i.name,
      description: i.description,
    }));
    dirty = upsert(k, { ...STEPS, items }, '4') || dirty;
  }

  // 5. Escolhas que não são talento.
  for (const [name, choice] of Object.entries(FEATURE_CHOICES)) {
    const feature = k.features.find((f) => f.name === name);
    if (!feature) throw new Error(`Característica "${name}" não encontrada.`);
    if (norm(feature.choice ?? null) !== norm(choice)) {
      feature.choice = choice;
      dirty = true;
      note(
        `5. "${name}": escolha "${choice.label}"${choice.freeText ? ' (texto livre)' : ''}.`
      );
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

  console.log(`== druida ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);
  console.log(dirty ? '\nHá mudanças.' : '\nNada a mudar: já está curada.');

  if (APPLY && dirty) {
    for (const p of ['features', 'levels', 'catalogs']) doc.markModified(p);
    await doc.save();
    console.log('Gravado em `classes` (druida).');
  } else if (!APPLY) {
    console.log('(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto.
if (process.argv[1]?.endsWith('curateDruida.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
