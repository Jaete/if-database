/**
 * Curadoria do Ilusionista, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateIlusionista.ts            # dry-run (padrão)
 *   npx tsx scripts/curateIlusionista.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. Nível 14: a célula "Esoterismo das Ilusões Menores +O show deve
 *    continuar" são duas características coladas; vira duas.
 * 2. "Poderes do Véu" (2º nível e "a cada três níveis após o 2º"): a classe
 *    guardava os 30 poderes na lista de talentos de classe (todos citam
 *    "poder de véu" / "reserva de véu"), então qualquer ilusionista os pegava
 *    como talento. Viram a lista de escolha "Poderes do Véu" (2, 5, 8, 11, 14,
 *    17, 20) e saem dos talentos.
 * 3. Mesmerista: os 20 truques implantáveis e os 14 aprimoramentos de Olhar
 *    Ousado estavam como habilidades de arquétipo sem nível (selecionáveis
 *    desde o 3º). Viram as listas "Truques de Mesmerista" (3 no 10º, +1 a
 *    cada 3 níveis) e "Olhar Ousado" (13º e a cada 4 níveis). "Desvio de
 *    Percepção" e "Timidez", colados no fim de outro item, voltam a ser itens.
 * 4. Listas coladas no texto viram listas do arquétipo: "Talentos de Arma
 *    Ilusória" da lâmina fantasma (3 no 10º, +1 a cada 3 níveis) e os
 *    "Poderes de Véu" do sábio dos sonhos / "Truques Magistris" do mesmerista
 *    (consultáveis: o fórum os põe "no lugar de" outro item).
 *
 * O QUE NÃO FAZ (dúbio ou sem fonte no fórum, ver relatório): talentos de
 * classe sem nível; "dois tipos de mago" da lâmina fantasma; escolha de
 * Imagem Mais Afiada Superior (arquétipo não tem `choice`); repetir Treinamento
 * Arcano (a lista não repete itens).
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
} from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { describeSchedule } from '../lib/catalogPicks';
import { extractCatalogRequirement } from '../lib/requirementHeader';
import { splitInlineList } from '../lib/inlineCatalog';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/* 1. Células ----------------------------------------------------------- */

const GLUED_CELL = 'Esoterismo das Ilusões Menores +O show deve continuar';
const GLUED_PARTS = ['Esoterismo das Ilusões Menores', 'O Show Deve Continuar'];

/* 2. Poderes do Véu ----------------------------------------------------- */

const VEIL_SLUG = 'poderes-do-veu';
const VEIL_BRIDGE =
  'Os poderes estão na lista Poderes do Véu, escolhidos na subida de nível.';
// "poder de véu Clone Sombrio" → o nome do poder, que o motor de trava lê.
const VEIL_REQUIREMENTS: Record<string, string> = {
  'Divisão Sombria': 'Clone Sombrio',
};

const VEIL_CATALOG: Omit<IClassCatalog, 'items'> = {
  name: 'Poderes do Véu',
  slug: VEIL_SLUG,
  kind: 'habilidades',
  pickable: true,
  pickLevels: [2, 5, 8, 11, 14, 17, 20],
  description:
    'A partir do 2º nível o ilusionista recebe um poder do véu, e ganha outro a cada três níveis de ilusionista após o 2º (5º, 8º, 11º, 14º, 17º e 20º).',
};

/* 3. Mesmerista --------------------------------------------------------- */

const MESMERISTA = 'mesmerista';
const TRICKS = [
  'Evasão Assombrosa',
  'Aceleração Compulsiva',
  'Corrente de Olhos',
  'Flanqueador Falso',
  'Disfarce Aterrador',
  'Passos nas Sombras',
  'Dádiva de Vontade',
  'Reação Ligada',
  'Fachada Frágil',
  'Espelho Mesmérico',
  'Pantomima Mesmérica',
  'Desvio de Percepção',
  'Surto Psicossomático',
  'Refletir Medo',
  'Reflexo de Fraqueza',
  'Ver na Escuridão',
  'Estilhaço Sombrio',
  'Escapar das Amarras',
  'Escudo Umbral',
  'Mensageiro Involuntário',
];
const GAZES = [
  'Desorientação',
  'Inquietação',
  'Infiltração',
  'Letalidade',
  'Cegueira Noturna',
  'Pesadelo',
  'Oscilação',
  'Iniciação Psíquica',
  'Restrição',
  'Sabotagem',
  'Magia Enfraquecida',
  'Lentidão',
  'Suscetibilidade',
  'Timidez',
];
/** Itens colados no fim de outro: o cabeçalho que o fórum usa e o dono. */
const GLUED_ITEMS: Record<string, { owner: string }> = {
  'Desvio de Percepção': { owner: 'Pantomima Mesmérica' },
  Timidez: { owner: 'Suscetibilidade' },
};

interface IListSpec {
  archetype: string;
  feature: string;
  catalog: Omit<IClassCatalog, 'items'>;
  bridge: string;
  /** Pré-requisito em forma que o motor de trava lê (o fórum escreve prosa). */
  requirements?: Record<string, string>;
}

const MESMERISTA_LISTS: IListSpec[] = [
  {
    archetype: MESMERISTA,
    feature: 'Truques de Mesmerista',
    bridge:
      'Os truques estão na lista Truques de Mesmerista, escolhidos na subida de nível.',
    catalog: {
      name: 'Truques de Mesmerista',
      slug: 'truques-de-mesmerista',
      kind: 'habilidades',
      pickable: true,
      pickLevels: [10, 10, 10, 13, 16, 19],
      requiresArchetype: MESMERISTA,
      requiresFeature: 'Truques de Mesmerista',
      description:
        'O mesmerista aprende 3 truques no 10º nível e mais 1 a cada 3 níveis depois (13º, 16º e 19º). Não pode escolher o mesmo truque mais de uma vez, salvo indicação contrária.',
    },
  },
  {
    archetype: MESMERISTA,
    feature: 'Olhar Ousado',
    bridge:
      'Os aprimoramentos estão na lista Olhar Ousado, escolhidos na subida de nível.',
    catalog: {
      name: 'Olhar Ousado',
      slug: 'olhar-ousado',
      kind: 'habilidades',
      pickable: true,
      pickLevels: [13, 17],
      requiresArchetype: MESMERISTA,
      requiresFeature: 'Olhar Ousado',
      description:
        'No 13º nível e a cada 4 níveis depois (17º), o olhar hipnótico impõe um efeito adicional ao alvo. A escolha não pode ser alterada depois, e o mesmo aprimoramento não pode ser escolhido mais de uma vez, salvo indicação contrária.',
    },
  },
];

/* 4. Listas coladas no texto -------------------------------------------- */

interface IInlineSpec extends IListSpec {
  names: string[];
}

const INLINE_LISTS: IInlineSpec[] = [
  {
    archetype: 'lamina-fantasma',
    feature: 'Talentos de Arma Ilusória',
    bridge:
      'Os talentos estão na lista Talentos de Arma Ilusória, escolhidos na subida de nível.',
    names: [
      'Lâmina da Perdição',
      'Lâmina Ofuscante',
      'Lâmina Brilhante',
      'Lâmina Deslumbrante',
      'Detalhe Mortal',
      'Golpe Dissipador',
      'Disruptivo',
      'Lâmina Duradoura',
      'Lâmina Fantasma',
      'Assalto Acelerado',
      'Precisão Ilusória',
      'Fio Ilusório',
      'Escudo Ilusório',
      'Dor Persistente',
      'Realização Persistente',
      'Ataque Precognitivo',
      'Defesa Precognitiva',
      'Quebra-Magias',
    ],
    requirements: {
      'Lâmina da Perdição': 'Ilusionista 15',
      'Lâmina Ofuscante': 'Lâmina Brilhante, raio de luz',
      'Lâmina Deslumbrante': 'Lâmina Brilhante',
      'Golpe Dissipador': 'Ilusionista 6',
      'Lâmina Fantasma': 'Ilusionista 6',
      'Assalto Acelerado': 'Ilusionista 6',
      'Quebra-Magias': 'Ilusionista 12',
    },
    catalog: {
      name: 'Talentos de Arma Ilusória',
      slug: 'talentos-de-arma-ilusoria',
      kind: 'habilidades',
      pickable: true,
      pickLevels: [10, 10, 10, 13, 16, 19],
      requiresArchetype: 'lamina-fantasma',
      requiresFeature: 'Talentos de Arma Ilusória',
      description:
        'A partir do 10º nível a lâmina fantasma ganha três talentos de arma ilusória e mais um a cada três níveis de ilusionista após o 10º (13º, 16º e 19º). Não pode escolher o mesmo talento mais de uma vez, salvo indicação contrária.',
    },
  },
  {
    archetype: 'sabio-dos-sonhos',
    feature: 'Poderes de Véu',
    bridge:
      'Os poderes estão na lista Poderes de Véu do Sábio dos Sonhos. Consultável: a escolha vale como um poder do véu.',
    names: [
      'Sonhador Aventureiro',
      'Assolar os Despertos',
      'Devorador de Sonhos',
      'Magia Onírica',
      'Sonhador',
      'Sonho Incorpóreo',
      'Maldição do Pesadelo',
      'Semear Ideia',
    ],
    requirements: {
      'Assolar os Despertos': 'Ilusionista 14',
      Sonhador: 'Ilusionista 14',
      'Sonho Incorpóreo': 'Ilusionista 11',
      'Maldição do Pesadelo': 'Ilusionista 12',
      'Semear Ideia': 'Ilusionista 12',
    },
    catalog: {
      name: 'Poderes de Véu do Sábio dos Sonhos',
      slug: 'poderes-de-veu-sabio-dos-sonhos',
      kind: 'habilidades',
      pickable: false,
      requiresArchetype: 'sabio-dos-sonhos',
      requiresFeature: 'Poderes de Véu',
      description:
        'Poderes de véu exclusivos do sábio dos sonhos: um deles em cada nível no qual normalmente ganharia um poder de véu. Consultável: a escolha vale como um poder do véu.',
    },
  },
  {
    archetype: MESMERISTA,
    feature: 'Truques Magistris',
    bridge:
      'Os truques estão na lista Truques Magistris. Consultável: a escolha vale como um truque de mesmerista.',
    names: [
      'Aliviar Dor',
      'Sanção Amaldiçoada',
      'Morte Fingida',
      'Livre no Corpo',
      'Retirada Mental',
      'Fusão Sombria',
      'Troca Espacial',
      'Visão de Sangue',
    ],
    catalog: {
      name: 'Truques Magistris',
      slug: 'truques-magistris',
      kind: 'habilidades',
      pickable: false,
      requiresArchetype: MESMERISTA,
      requiresFeature: 'Truques Magistris',
      description:
        'No 18º nível o mesmerista escolhe 3 destes truques magistris no lugar de um truque de mesmerista, e ganha um adicional a cada 2 níveis depois. Usar um consome dois usos da habilidade de truques. Consultável: a escolha vale como um truque de mesmerista.',
    },
  },
];

/* helpers ---------------------------------------------------------------- */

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

const withDot = (s: string) => s.trimEnd().replace(/:\s*$/, '.');
const itemLabel = (i: IClassCatalogItem) =>
  i.name + (i.requirement ? ` [${i.requirement}]` : '');

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'ilusionista' });
  if (!doc) throw new Error('Classe "ilusionista" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.talents = k.talents ?? [];
  k.catalogs = k.catalogs ?? [];
  let dirty = false;
  const touched = new Set<string>();

  const putCatalog = (c: IClassCatalog, label: string) => {
    const catalogs = k.catalogs!;
    const i = catalogs.findIndex((x) => x.slug === c.slug);
    const same = i >= 0 && norm(catalogs[i]) === norm(c);
    if (i >= 0) catalogs[i] = c;
    else catalogs.push(c);
    if (!same) {
      dirty = true;
      touched.add('catalogs');
    }
    note(
      `${label}: lista "${c.name}" ${same ? 'já estava assim' : i >= 0 ? 'atualizada' : 'criada'}, ${c.items?.length ?? 0} itens, cronograma [${describeSchedule(c) || 'consultável'}]${c.requiresArchetype ? `, só ${c.requiresArchetype}` : ''}${c.requiresFeature ? `, requer "${c.requiresFeature}"` : ''}. Itens: ${(c.items ?? []).map(itemLabel).join(', ')}.`
    );
  };

  /** Texto-ponte no fim da descrição, uma vez só. */
  const bridge = (f: IClassFeature, text: string) => {
    if ((f.description ?? '').includes(text)) return;
    f.description = `${withDot(f.description ?? '')}\n\n${text}`;
    dirty = true;
    touched.add('features').add('archetypes');
  };

  // 1. Célula do nível 14 ----------------------------------------------
  for (const row of k.levels ?? []) {
    const glued = (row.grants ?? []).findIndex((g) =>
      g.options.some((o) => o.name === GLUED_CELL)
    );
    if (glued >= 0) {
      (row.grants ?? []).splice(
        glued,
        1,
        ...GLUED_PARTS.map((name) => ({ options: [{ name }] }))
      );
      row.features = (row.features ?? []).flatMap((n) =>
        n === GLUED_CELL ? GLUED_PARTS : [n]
      );
      dirty = true;
      touched.add('levels');
      note(
        `1. Nível ${row.level}: célula colada separada em ${GLUED_PARTS.join(' + ')}.`
      );
    }
  }

  // 2. Poderes do Véu ---------------------------------------------------
  {
    const veil = k.features.find(
      (f) => featureKey(f.name) === 'poderes do veu'
    );
    if (!veil) throw new Error('Característica "Poderes do Véu" não existe.');
    const powers = k.talents;
    if (powers.length === 0) {
      note('2. Poderes do Véu: os talentos de classe já foram movidos.');
    } else {
      if (powers.length !== 30) {
        throw new Error(
          `Esperava 30 poderes nos talentos, achei ${powers.length}.`
        );
      }
      const items: IClassCatalogItem[] = powers.map((t) => {
        const ex = extractCatalogRequirement(t.description ?? '');
        const requirement =
          VEIL_REQUIREMENTS[t.name] ?? ex.requirement ?? t.requirement;
        return {
          name: t.name,
          description: (ex.rest ?? t.description ?? '').trim(),
          ...(requirement ? { requirement } : {}),
        };
      });
      putCatalog({ ...VEIL_CATALOG, items } as IClassCatalog, '2');
      k.talents = [];
      dirty = true;
      touched.add('talents');
    }
    bridge(veil, VEIL_BRIDGE);
  }

  // 3. Mesmerista: itens soltos como habilidades -------------------------
  const mesmerista = (k.archetypes ?? []).find((a) => a.slug === MESMERISTA);
  if (!mesmerista) throw new Error('Arquétipo mesmerista não encontrado.');
  const feats = () => mesmerista.features ?? [];
  const findFeat = (name: string) =>
    feats().find((f) => featureKey(f.name) === featureKey(name));

  const takeItems = (names: string[]): IClassCatalogItem[] | null => {
    if (!names.some((n) => !GLUED_ITEMS[n] && findFeat(n))) return null;
    const items: IClassCatalogItem[] = [];
    for (const name of names) {
      const glued = GLUED_ITEMS[name];
      if (glued) {
        const owner = findFeat(glued.owner);
        const text = owner?.description ?? '';
        const at = text.indexOf(`\n${name}\n`);
        if (owner && at >= 0) {
          items.push({
            name,
            description: text.slice(at + name.length + 2).trim(),
          });
          owner.description = text.slice(0, at).trimEnd();
          continue;
        }
        // Já separado numa rodada anterior? Então o item mora na lista.
        const known = (k.catalogs ?? [])
          .flatMap((c) => c.items ?? [])
          .find((i) => i.name === name);
        if (known) {
          items.push(known);
          continue;
        }
        throw new Error(`"${name}" não achado dentro de "${glued.owner}".`);
      }
      const f = findFeat(name);
      if (!f) throw new Error(`Habilidade "${name}" não achada.`);
      items.push({ name: f.name, description: (f.description ?? '').trim() });
    }
    return items;
  };

  const removeFeats = (names: string[]) => {
    const keys = new Set(names.map(featureKey));
    mesmerista.features = feats().filter((f) => !keys.has(featureKey(f.name)));
  };

  const groups: [string, string[], IListSpec][] = [
    ['3', TRICKS, MESMERISTA_LISTS[0]],
    ['3', GAZES, MESMERISTA_LISTS[1]],
  ];
  for (const [label, names, spec] of groups) {
    const exists = (k.catalogs ?? []).find((c) => c.slug === spec.catalog.slug);
    const items = takeItems(names);
    const head = findFeat(spec.feature);
    if (!head) throw new Error(`Habilidade "${spec.feature}" não achada.`);
    if (items) {
      putCatalog({ ...spec.catalog, items } as IClassCatalog, label);
      removeFeats(names);
      dirty = true;
      touched.add('archetypes');
    } else if (exists) {
      note(`${label}: lista "${spec.catalog.name}" já estava assim.`);
    } else {
      throw new Error(`Itens de "${spec.feature}" sumiram sem lista.`);
    }
    bridge(head, spec.bridge);
  }

  // 4. Listas coladas no texto -------------------------------------------
  for (const spec of INLINE_LISTS) {
    const arch = (k.archetypes ?? []).find((a) => a.slug === spec.archetype);
    const f = arch?.features?.find(
      (x) => featureKey(x.name) === featureKey(spec.feature)
    );
    if (!f) {
      throw new Error(
        `Habilidade "${spec.archetype}/${spec.feature}" não existe.`
      );
    }
    if ((f.description ?? '').includes(spec.bridge)) {
      note(`4. ${spec.catalog.name}: já é texto-ponte.`);
      continue;
    }
    const split = splitInlineList(f.description ?? '', spec.names);
    if (split.missing.length > 0) {
      throw new Error(
        `${spec.catalog.name}: itens não achados: ${split.missing.join(', ')}.`
      );
    }
    const items = split.items.map((it) => {
      const requirement = spec.requirements?.[it.name];
      return {
        name: it.name,
        description: it.description,
        ...(requirement ? { requirement } : {}),
      };
    });
    putCatalog({ ...spec.catalog, items } as IClassCatalog, '4');
    f.description = `${withDot(split.intro)}\n\n${spec.bridge}`;
    dirty = true;
    touched.add('archetypes');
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

  console.log(`== ilusionista ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);
  console.log(dirty ? '\nHá mudanças.' : '\nNada a mudar: já está curada.');

  if (APPLY && dirty) {
    for (const p of touched) doc.markModified(p);
    await doc.save();
    console.log('Gravado em `classes` (ilusionista).');
  } else if (!APPLY) {
    console.log('(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

if (process.argv[1]?.endsWith('curateIlusionista.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
