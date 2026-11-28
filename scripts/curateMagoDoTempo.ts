/**
 * Curadoria do Mago do Tempo, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateMagoDoTempo.ts            # dry-run (padrão)
 *   npx tsx scripts/curateMagoDoTempo.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. A célula cede ao nome da característica: nível 16 "Magia por 1 slot" →
 *    "Magia de 1 slot"; nível 19 "Sincronização Temporal" → "Sintonização
 *    Temporal" (o texto da característica diz "sintonizar").
 * 2. "Aevum" (nível 7): "deve escolher um único poder da lista abaixo ...
 *    poderes adicionais nos níveis 9, 13 e 17". Os 8 poderes estavam soltos nos
 *    blocos de conteúdo; viram a lista de escolha "Poderes de Aevum" (7, 9, 13
 *    e 17). Estase Temporal pede 8º nível e Parar o Tempo 12º (texto do próprio
 *    poder).
 * 3. Talentos Temporais Avançados (grupo): o cabeçalho diz "A partir do 12º
 *    nível", então ganham `level: 12` (exceto os que já pedem nível maior).
 * 4. Listas coladas nas habilidades de arquétipo viram listas consultáveis
 *    (`pickable: false`, só do arquétipo): Talentos Temporais do Cronodançarino
 *    (nv 16), Ævum do Cronodançarino (nv 18) e Talentos Temporais do Recreos
 *    (nv 10). O fórum diz "além de poder escolher os normais"; a ficha não tem
 *    como somar itens de arquétipo às vagas de talento/ævum.
 *
 * NÃO faz (dúbio ou sem fonte, ver relatório): célula "Proficiência Mágica"
 * (nível 1, sem texto em nenhum lugar); Magia Abreviada (tabela 11, texto 14:
 * a tabela vence); armas do Equilíbrio do Tempo (escolha em arquétipo, sem
 * suporte a `choice`); talentos concedidos que não existem.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type {
  IClassCatalog,
  IClassCatalogItem,
  IClassFeature,
  ITalent,
} from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { splitInlineList } from '../lib/inlineCatalog';
import { describeSchedule } from '../lib/catalogPicks';
import {
  classNameVariants,
  talentRequiredLevel,
} from '../lib/talentRequirement';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/* 1. Células ----------------------------------------------------------- */

export const CELL_RENAMES: Record<number, Record<string, string>> = {
  16: { 'Magia por 1 slot': 'Magia de 1 slot' },
  19: { 'Sincronização Temporal': 'Sintonização Temporal' },
};

/* 2. Poderes de Aevum --------------------------------------------------- */

const AEVUM_POWERS = [
  'Tempo de Projétil',
  'Cruz Temporal',
  'Quebrar o Tempo',
  'Estase Temporal',
  'Parar o Tempo',
  'Entropia',
  'Linha do Tempo Preferida',
  'Linha do Tempo Reversa',
];

/** O pré-requisito do próprio poder, em forma que o motor de trava lê. */
export const AEVUM_REQUIREMENTS: Record<string, string> = {
  'Estase Temporal': 'Mago do Tempo 8',
  'Parar o Tempo': 'Mago do Tempo 12',
};

const AEVUM_BRIDGE =
  'Os poderes estão na lista Poderes de Aevum, escolhidos na subida de nível.';

const AEVUM_CATALOG: Omit<IClassCatalog, 'items'> = {
  name: 'Poderes de Aevum',
  slug: 'poderes-de-aevum',
  kind: 'habilidades',
  pickable: true,
  pickLevels: [7, 9, 13, 17],
  description:
    'Ao obter Aevum (7º nível), o mago do tempo escolhe um único poder da lista abaixo e ganha 1 aevum por dia. Adquire poderes adicionais nos níveis 9, 13 e 17, e o total diário de aevum aumenta em +1 a cada um desses níveis. Gastar um aevum é uma ação padrão, a menos que o poder indique o contrário.',
};

/* 3. Avançados ---------------------------------------------------------- */

const ADVANCED_GROUP = 'Talentos Temporais Avançados';
const ADVANCED_LEVEL = 12;

/* 4. Listas de arquétipo ------------------------------------------------ */

interface IArchetypeList {
  archetype: string;
  feature: string;
  names: string[];
  /** Pré-requisito do item em forma que o motor lê (o fórum escreve prosa). */
  requirements?: Record<string, string>;
  catalog: Omit<IClassCatalog, 'items'>;
  bridge: string;
}

const ARCHETYPE_LISTS: IArchetypeList[] = [
  {
    archetype: 'cronodancarino',
    feature: 'Talentos Temporais',
    names: ['Evasão Aprimorada', 'Golpe Supersônico'],
    catalog: {
      name: 'Talentos Temporais do Cronodançarino',
      slug: 'talentos-temporais-cronodancarino',
      kind: 'habilidades',
      pickable: false,
      requiresArchetype: 'cronodancarino',
      requiresFeature: 'Talentos Temporais',
      description:
        'Além de poder escolher talentos temporais normais, o cronodançarino pode escolher também os talentos abaixo. Consultável: a escolha vale como um talento temporal.',
    },
    bridge: 'Os talentos estão na lista Talentos Temporais do Cronodançarino.',
  },
  {
    archetype: 'cronodancarino',
    feature: 'Ævum',
    names: ['Momento Ápice', 'Areias do Tempo', 'Última Valsa'],
    catalog: {
      name: 'Ævum do Cronodançarino',
      slug: 'aevum-cronodancarino',
      kind: 'habilidades',
      pickable: false,
      requiresArchetype: 'cronodancarino',
      requiresFeature: 'Ævum',
      description:
        'Além de poder escolher habilidades de ævum normais, o cronodançarino pode escolher também as habilidades abaixo. Consultável: a escolha vale como um poder de Aevum.',
    },
    bridge: 'As habilidades estão na lista Ævum do Cronodançarino.',
  },
  {
    archetype: 'recreos',
    feature: 'Talentos Temporais',
    names: [
      'Entropia em Ruína',
      'Aprendizado de Magias Aprimorado',
      'Presente',
      'Fragmento Regenerativo',
      'Aprendizado de Magias',
    ],
    requirements: {
      'Aprendizado de Magias Aprimorado':
        'Mago do Tempo 13, Aprendizado de Magias',
      'Fragmento Regenerativo': 'Mago do Tempo 14',
      'Aprendizado de Magias': 'Mago do Tempo 4',
    },
    catalog: {
      name: 'Talentos Temporais do Recreos',
      slug: 'talentos-temporais-recreos',
      kind: 'habilidades',
      pickable: false,
      requiresArchetype: 'recreos',
      requiresFeature: 'Talentos Temporais',
      description:
        'O recreos perde acesso a alguns talentos temporais (ver a habilidade) e ganha os talentos abaixo. Consultável: a escolha vale como um talento temporal.',
    },
    bridge: 'Os talentos estão na lista Talentos Temporais do Recreos.',
  },
];

const withDot = (s: string) => s.trimEnd().replace(/:\s*$/, '.');

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'mago-do-tempo' });
  if (!doc) throw new Error('Classe "mago-do-tempo" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];
  k.talents = k.talents ?? [];
  k.contentBlocks = k.contentBlocks ?? [];

  const putCatalog = (c: IClassCatalog) => {
    const i = k.catalogs!.findIndex((x) => x.slug === c.slug);
    if (i >= 0) k.catalogs![i] = c;
    else k.catalogs!.push(c);
  };

  // 1. células ---------------------------------------------------------
  for (const row of k.levels ?? []) {
    const map = CELL_RENAMES[row.level];
    if (!map) continue;
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = map[o.name];
        if (!to) continue;
        note(`1. Nível ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
      }
    }
    row.features = (row.features ?? []).map((n) => map[n] ?? n);
  }

  // 2. Aevum -----------------------------------------------------------
  const aevum = k.features.find((f) => featureKey(f.name) === 'aevum');
  if (!aevum) throw new Error('Característica "Aevum" não existe.');
  const blocks = k.contentBlocks.filter((b) =>
    AEVUM_POWERS.includes(b.title ?? '')
  );
  if (blocks.length === 0 && (aevum.description ?? '').includes(AEVUM_BRIDGE)) {
    note('2. Aevum: lista "Poderes de Aevum" já existe.');
  } else {
    if (blocks.length !== AEVUM_POWERS.length) {
      throw new Error(
        `Aevum: esperava ${AEVUM_POWERS.length} blocos de poder, achei ${blocks.length}.`
      );
    }
    const items: IClassCatalogItem[] = AEVUM_POWERS.map((title) => {
      const block = blocks.find((b) => b.title === title)!;
      // O "Pré-requisito:" do fórum é uma frase; o motor lê "Mago do Tempo N".
      const lines = (block.content ?? '')
        .split('\n')
        .filter((l) => !/^\s*pr[eé]-?requisitos?\s*:/i.test(l));
      const requirement = AEVUM_REQUIREMENTS[title];
      return {
        name: title,
        description: lines.join('\n').trim(),
        ...(requirement ? { requirement } : {}),
      };
    });
    putCatalog({ ...AEVUM_CATALOG, items } as IClassCatalog);
    k.contentBlocks = k.contentBlocks.filter(
      (b) => !AEVUM_POWERS.includes(b.title ?? '')
    );
    aevum.description = `${withDot(aevum.description ?? '')}\n\n${AEVUM_BRIDGE}`;
    note(
      `2. Aevum: lista "Poderes de Aevum" com ${items.length} poderes (${items.map((i) => i.name + (i.requirement ? ` [${i.requirement}]` : '')).join(', ')}), níveis 7, 9, 13, 17; blocos soltos removidos; texto-ponte.`
    );
  }

  // 3. avançados -------------------------------------------------------
  const names = classNameVariants(k.name, k.aliases ?? []);
  for (const t of k.talents as ITalent[]) {
    if (t.group === ADVANCED_GROUP && !t.level) {
      if (talentRequiredLevel(t, names) < ADVANCED_LEVEL) {
        t.level = ADVANCED_LEVEL;
        note(`3. "${t.name}": level ${ADVANCED_LEVEL} (avançado).`);
      }
    }
  }

  // 4. listas de arquétipo ---------------------------------------------
  for (const spec of ARCHETYPE_LISTS) {
    const arch = k.archetypes?.find((a) => a.slug === spec.archetype);
    const f = arch?.features?.find(
      (x) => featureKey(x.name) === featureKey(spec.feature)
    ) as IClassFeature | undefined;
    if (!f) {
      throw new Error(
        `Habilidade "${spec.archetype}/${spec.feature}" não existe.`
      );
    }
    const text = f.description ?? '';
    if (text.includes(spec.bridge)) {
      note(`4. ${spec.catalog.name}: já é texto-ponte.`);
      continue;
    }
    const split = splitInlineList(text, spec.names);
    if (split.missing.length > 0) {
      throw new Error(
        `${spec.catalog.name}: itens não achados: ${split.missing.join(', ')}.`
      );
    }
    const items = split.items.map((it) => {
      const requirement = spec.requirements?.[it.name] ?? it.requirement;
      return {
        name: it.name,
        description: it.description,
        ...(requirement ? { requirement } : {}),
      };
    });
    putCatalog({ ...spec.catalog, items } as IClassCatalog);
    f.description = `${withDot(split.intro)}\n\n${spec.bridge}`;
    note(
      `4. ${spec.catalog.name}: ${items.length} itens (${items.map((i) => i.name + (i.requirement ? ` [${i.requirement}]` : '')).join(', ')}); texto-ponte.`
    );
  }

  // conferências -------------------------------------------------------
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/talent/.test(key) || /^\+\d/.test(o.name.trim())) continue;
        if (/arquetipo/.test(key)) continue;
        if (!keys.has(key)) orphans.push(`nv ${row.level}: ${o.name}`);
      }
    }
  }
  note(
    orphans.length
      ? `Conferência: ${orphans.length} célula(s) sem característica: ${orphans.join('; ')}.`
      : 'Conferência: toda célula resolve.'
  );
  for (const c of k.catalogs) {
    note(
      `Conferência: lista "${c.name}" — ${c.items?.length ?? 0} itens, pickable=${c.pickable}, cronograma [${describeSchedule(c) || 'nenhum'}]${c.requiresArchetype ? `, só ${c.requiresArchetype}` : ''}${c.requiresFeature ? `, requer "${c.requiresFeature}"` : ''}.`
    );
  }

  console.log(`== mago-do-tempo ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);

  if (APPLY) {
    for (const p of [
      'features',
      'archetypes',
      'levels',
      'talents',
      'catalogs',
      'contentBlocks',
    ]) {
      doc.markModified(p);
    }
    await doc.save();
    console.log('\nGravado em `classes` (mago-do-tempo).');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

if (process.argv[1]?.endsWith('curateMagoDoTempo.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
