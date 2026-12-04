/**
 * Curadoria mínima dos dados da classe Dançarino (fatia 5).
 *
 *   npx tsx scripts/curateDancarino.ts            # dry-run (padrão): só mostra
 *   npx tsx scripts/curateDancarino.ts --apply    # grava na coleção `classes`
 *
 * 1. Nível 19: "Habildiade de arquétipo ou talento" (com erro de digitação)
 *    estava na coluna de atributos. Vira a concessão com duas opções, a forma
 *    que `archetypeBranchOf` reconhece, e a coluna é limpa.
 * 2. Nível 16: "Dança da píton esmagadora + evasão aprimorada + Dança do Tigre
 *    Saltador" também estava na coluna de atributos, mas as três já existem
 *    como características de nível 16. Viram três concessões (uma por
 *    característica, com o nome canônico) e a coluna é limpa.
 *
 * 3. Célula do nível 11 "contra-dança" → "Contradança" (a célula cede ao nome
 *    da característica) e "Talent" → "Talento" na coluna de atributos do 17.
 * 4. Danças Místicas: cronograma 7 (já com 2), 10, 13, 16, 19 (a tabela e a
 *    característica dizem 7º; o texto da lista dizia 6º, a tabela vence). As
 *    duas "Dança da Lâmina" e as duas "Valsa Curativa" ganham nomes distintos.
 * 5. Corifeu: os 20 talentos soltos como habilidades de arquétipo viram a
 *    lista "Talentos de Corifeu" (5, 7, …, 19); o pré-requisito sai do começo
 *    da descrição para `requirement` ("8º nível" → "Dançarina 8").
 * 6. Artista da Dança: os 16 talentos de vigor (duas árvores) viram a lista
 *    "Talentos de Vigor" (5, 7, …, 19); "Treinamento com Chakram" e "En Avant"
 *    ganham nível 10 e "Passos de Dança" nível 5 (o texto diz o nível).
 *
 * NÃO faz (ver relatório): Finalizações de Dança (os nomes se perderam),
 * talentos de dança avançados (a lista não marca quais são), "ou talento de
 * dançarino" do Artista, nomes de pré-requisito que não batem.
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
  IClassLevel,
} from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { archetypeBranchesOf } from '../services/talentSlots';
import { describeSchedule } from '../lib/catalogPicks';
import { extractCatalogRequirement } from '../lib/requirementHeader';

const APPLY = process.argv.includes('--apply');
let dirtyLevels = false;
const changes: string[] = [];
const note = (s: string) => changes.push(s);

const L19_TYPO = 'Habildiade de arquétipo ou talento';
const L16_CELL =
  'Dança da píton esmagadora + evasão aprimorada + Dança do Tigre Saltador';

const show = (l: IClassLevel) =>
  JSON.stringify({
    features: l.features,
    abilityScoreIncrease: l.abilityScoreIncrease,
    grants: l.grants,
  });

/** Forma comparável: o Mongoose acrescenta `[]` vazios e `_id`. */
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

/** "10º nível e talento Batida de Outro Tambor" → "Dançarina 10, Batida de Outro Tambor". */
export function normalizeRequirement(value: string): string {
  return value
    .replace(/\.$/, '')
    .split(/\s*(?:,|\be\b)\s*/)
    .map((part) => {
      const lvl = /^(\d+)º\s+nível$/i.exec(part.trim());
      if (lvl) return `Dançarina ${lvl[1]}`;
      return part.replace(/^talentos?\s+/i, '').trim();
    })
    .filter(Boolean)
    .join(', ');
}

const ODD_LEVELS = [5, 7, 9, 11, 13, 15, 17, 19];

const CORIFEU = {
  archetype: 'corifeu',
  mother: 'Talentos de Corifeu',
  first: 'Aplausos',
  last: 'Andando na Maldade',
  catalog: {
    name: 'Talentos de Corifeu',
    slug: 'talentos-de-corifeu',
    kind: 'habilidades' as const,
    pickable: true,
    pickLevels: ODD_LEVELS,
    requiresArchetype: 'corifeu',
    description:
      'A partir do 5º nível, o Corifeu recebe 1 talento de Corifeu de qualquer árvore de talentos. Recebe um talento adicional a cada 2 níveis de dançarino adquiridos após o 5º nível. Não pode selecionar o mesmo talento mais de uma vez.',
  },
  bridge:
    'Os talentos de Corifeu estão na lista Talentos de Corifeu, escolhidos na subida de nível.',
};

const ARTIST = {
  archetype: 'artista-da-danca',
  mother: 'Árvore de Estilos do Punho do Dragão',
  // Dragão das Sombras e Dragão Azul, na ordem do fórum.
  from: 'Dança da Mariposa',
  to: 'Aura do Dragão Azul',
  skip: ['Árvore do Estilo do Punho do Dragão Azul'],
  catalog: {
    name: 'Talentos de Vigor',
    slug: 'talentos-de-vigor',
    kind: 'habilidades' as const,
    pickable: true,
    pickLevels: ODD_LEVELS,
    requiresArchetype: 'artista-da-danca',
    description:
      'No 5º nível, e a cada dois níveis de dançarino depois disso, o artista da dança recebe um talento de vigor, das árvores Dragão das Sombras e Dragão Azul. Os talentos custam pontos do reservatório de vigor.',
  },
  bridge:
    'Os talentos de vigor das duas árvores (Dragão das Sombras e Dragão Azul) estão na lista Talentos de Vigor, escolhidos na subida de nível.',
  levels: {
    'Passos de Dança': 5,
    'Treinamento com Chakram': 10,
    'En Avant': 10,
  } as Record<string, number>,
};

/** Itens da lista a partir de uma faixa contígua de habilidades de arquétipo. */
function itemsFrom(feats: IClassFeature[]): IClassCatalogItem[] {
  return feats.map((f) => {
    const x = extractCatalogRequirement(f.description ?? '');
    return {
      name: f.name,
      description: x.rest ?? f.description ?? '',
      ...(x.requirement
        ? { requirement: normalizeRequirement(x.requirement) }
        : {}),
    };
  });
}

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'dancarino' });
  if (!doc) throw new Error('Classe "dancarino" não existe.');
  const k = doc as unknown as ICharacterClass;
  const levels = k.levels ?? [];
  const row = (n: number) => levels.find((l) => l.level === n);

  // ---- nível 19 ----------------------------------------------------------
  const r19 = row(19);
  if (!r19) note('AVISO: linha do nível 19 não encontrada.');
  else if ((r19.abilityScoreIncrease ?? '').trim() === L19_TYPO) {
    note(`ANTES nv 19: ${show(r19)}`);
    r19.grants = [
      { options: [{ name: 'Habilidade de Arquétipo' }, { name: 'Talento' }] },
    ];
    r19.features = ['Habilidade de Arquétipo', 'Talento'];
    r19.abilityScoreIncrease = undefined;
    note(`DEPOIS nv 19: ${show(r19)}`);
  } else {
    note('Nível 19: já corrigido (ou o texto mudou; nada feito).');
  }

  // ---- nível 16 ----------------------------------------------------------
  const r16 = row(16);
  if (!r16) note('AVISO: linha do nível 16 não encontrada.');
  else if ((r16.abilityScoreIncrease ?? '').trim() === L16_CELL) {
    const names = (k.features ?? [])
      .filter((f) => f.level === 16)
      .map((f) => f.name);
    const wanted = L16_CELL.split('+').map((s) => featureKey(s.trim()));
    const resolved = wanted.map((w) => names.find((n) => featureKey(n) === w));
    if (resolved.some((n) => !n)) {
      note(
        `PENDÊNCIA nv 16: nem todas as características existem (${names.join(', ')}); não mexido.`
      );
    } else {
      note(`ANTES nv 16: ${show(r16)}`);
      const ok = resolved as string[];
      r16.grants = ok.map((name) => ({ options: [{ name }] }));
      r16.features = ok;
      r16.abilityScoreIncrease = undefined;
      note(`DEPOIS nv 16: ${show(r16)}`);
    }
  } else {
    note('Nível 16: já corrigido (ou o texto mudou; nada feito).');
  }

  // ---- nível 11 e 17 -------------------------------------------------------
  const r11 = row(11);
  for (const g of r11?.grants ?? []) {
    for (const o of g.options) {
      if (o.name === 'contra-dança') {
        o.name = 'Contradança';
        note('nv 11: célula "contra-dança" → "Contradança".');
        dirtyLevels = true;
      }
    }
  }
  if (r11?.features?.includes('contra-dança')) {
    r11.features = r11.features.map((n) =>
      n === 'contra-dança' ? 'Contradança' : n
    );
    dirtyLevels = true;
  }
  const r17 = row(17);
  if (
    r17?.abilityScoreIncrease &&
    /\bTalent\s*$/.test(r17.abilityScoreIncrease)
  ) {
    r17.abilityScoreIncrease = r17.abilityScoreIncrease.replace(
      /\bTalent\s*$/,
      'Talento'
    );
    note(`nv 17: coluna de atributos → "${r17.abilityScoreIncrease}".`);
    dirtyLevels = true;
  }

  // ---- Danças Místicas -----------------------------------------------------
  k.catalogs = k.catalogs ?? [];
  const dances = k.catalogs.find((c) => c.slug === 'dancas-misticas');
  if (!dances) throw new Error('Lista "Danças Místicas" não existe.');
  const before = norm(dances);
  const renames: [string, RegExp, string][] = [
    ['Dança da Lâmina', /^Dançarina 16\b/, 'Dança da Lâmina II'],
    ['Valsa Curativa', /^Dançarina 8\b/, 'Valsa Curativa (Esuna)'],
  ];
  for (const [name, req, to] of renames) {
    const hit = (dances.items ?? []).find(
      (i) => i.name === name && req.test(i.requirement ?? '')
    );
    if (hit) {
      hit.name = to;
      note(`Danças Místicas: "${name}" (${hit.requirement}) → "${to}".`);
    }
  }
  dances.pickable = true;
  dances.pickLevels = [7, 7, 10, 13, 16, 19];
  dances.description = (dances.description ?? '').replace(
    /^A partir do 6º nível, e a cada três níveis de dançarina após isso, a dançarina aprende uma nova dança mística\./,
    'A partir do 7º nível, e a cada três níveis de dançarina após isso, a dançarina aprende uma nova dança mística, podendo começar já com 2.'
  );
  const dupNames = (dances.items ?? [])
    .map((i) => featureKey(i.name))
    .filter((n, i, a) => a.indexOf(n) !== i);
  note(
    dupNames.length
      ? `AVISO: nomes duplicados em Danças Místicas: ${dupNames.join(', ')}.`
      : 'Danças Místicas: nomes únicos.'
  );
  note(`Danças Místicas: cronograma [${describeSchedule(dances)}].`);
  const dancesChanged = norm(dances) !== before;
  const talentList = k.catalogs.find((c) => c.slug === 'talentos-de-danca');
  if (talentList) {
    note(`Talentos de Dança: cronograma [${describeSchedule(talentList)}].`);
  }

  // ---- listas dos arquétipos -----------------------------------------------
  const upsert = (
    catalog: IClassCatalog,
    items: IClassCatalogItem[],
    label: string
  ) => {
    const i = k.catalogs!.findIndex((c) => c.slug === catalog.slug);
    const next = { ...catalog, items } as IClassCatalog;
    const same = i >= 0 && norm(k.catalogs![i]) === norm(next);
    if (i >= 0) k.catalogs![i] = next;
    else k.catalogs!.push(next);
    note(
      `${label}: lista "${catalog.name}" ${same ? 'já estava assim' : i >= 0 ? 'atualizada' : 'criada'} com ${items.length} itens, cronograma [${describeSchedule(catalog)}].`
    );
    return !same;
  };
  const bridge = (mother: IClassFeature, text: string) => {
    if ((mother.description ?? '').includes(text)) return false;
    mother.description = `${(mother.description ?? '').trimEnd()}\n\n${text}`;
    note(`"${mother.name}": texto-ponte acrescentado.`);
    return true;
  };
  let dirtyArch = false;
  let dirtyCat = dancesChanged;

  // Corifeu
  const cor = (k.archetypes ?? []).find((a) => a.slug === CORIFEU.archetype);
  if (!cor) throw new Error('Arquétipo corifeu não existe.');
  const cf = cor.features ?? [];
  const cFrom = cf.findIndex((f) => f.name === CORIFEU.first);
  const cTo = cf.findIndex((f) => f.name === CORIFEU.last);
  if (cFrom >= 0 && cTo >= cFrom) {
    const slice = cf.slice(cFrom, cTo + 1);
    const bad = slice.filter((f) => f.level !== undefined && f.level !== null);
    if (bad.length)
      throw new Error(`Corifeu: itens com nível: ${bad.map((f) => f.name)}`);
    const items = itemsFrom(slice);
    note(
      `Corifeu: ${items.length} talentos lidos; requisitos: ${items
        .filter((i) => i.requirement)
        .map((i) => `${i.name} [${i.requirement}]`)
        .join('; ')}.`
    );
    dirtyCat = upsert(CORIFEU.catalog, items, 'Corifeu') || dirtyCat;
    cor.features = [
      ...cf.slice(0, cFrom),
      ...cf.slice(cTo + 1),
    ] as IClassFeature[];
    note(`Corifeu: ${slice.length} habilidades removidas do arquétipo.`);
    dirtyArch = true;
  } else {
    note('Corifeu: talentos já movidos para a lista (nada a fazer).');
  }
  const corMother = cor.features?.find((f) => f.name === CORIFEU.mother);
  if (corMother && bridge(corMother, CORIFEU.bridge)) dirtyArch = true;

  // Artista da Dança
  const art = (k.archetypes ?? []).find((a) => a.slug === ARTIST.archetype);
  if (!art) throw new Error('Arquétipo artista-da-danca não existe.');
  const af = art.features ?? [];
  const aFrom = af.findIndex((f) => f.name === ARTIST.from);
  const aTo = af.findIndex((f) => f.name === ARTIST.to);
  if (aFrom >= 0 && aTo >= aFrom) {
    const range = af.slice(aFrom, aTo + 1);
    const slice = range.filter((f) => !ARTIST.skip.includes(f.name));
    const bad = slice.filter((f) => f.level !== undefined && f.level !== null);
    if (bad.length)
      throw new Error(`Artista: itens com nível: ${bad.map((f) => f.name)}`);
    const items = itemsFrom(slice);
    note(
      `Artista: ${items.length} talentos de vigor lidos; requisitos: ${items
        .filter((i) => i.requirement)
        .map((i) => `${i.name} [${i.requirement}]`)
        .join('; ')}.`
    );
    dirtyCat = upsert(ARTIST.catalog, items, 'Artista') || dirtyCat;
    // A faixa inclui o cabeçalho da árvore Azul, que fica (texto da árvore).
    const keep = range.filter((f) => ARTIST.skip.includes(f.name));
    art.features = [
      ...af.slice(0, aFrom),
      ...keep,
      ...af.slice(aTo + 1),
    ] as IClassFeature[];
    note(`Artista: ${slice.length} habilidades removidas do arquétipo.`);
    dirtyArch = true;
  } else {
    note('Artista: talentos de vigor já movidos para a lista (nada a fazer).');
  }
  for (const f of art.features ?? []) {
    const want = ARTIST.levels[f.name];
    if (want !== undefined && f.level !== want) {
      note(`Artista: "${f.name}" nível ${f.level ?? 'sem'} → ${want}.`);
      f.level = want;
      dirtyArch = true;
    }
  }
  const artMother = art.features?.find((f) => f.name === ARTIST.mother);
  if (artMother && bridge(artMother, ARTIST.bridge)) dirtyArch = true;

  // ---- conferência ---------------------------------------------------------
  const keys = new Set((k.features ?? []).map((f) => featureKey(f.name)));
  const cells: string[] = [];
  for (const lvl of levels) {
    for (const g of lvl.grants ?? []) {
      for (const o of g.options) {
        const key = featureKey(o.name);
        if (/^talentos?$/.test(key) || /arquetipo/.test(key)) continue;
        if (!keys.has(key)) cells.push(`nv ${lvl.level}: ${o.name}`);
      }
    }
  }
  note(
    cells.length
      ? `Células sem característica (exatas): ${cells.join('; ')}.`
      : 'Conferência: toda célula da tabela resolve para uma característica.'
  );
  const leftovers = levels
    .filter(
      (l) => l.abilityScoreIncrease && !/atributo/i.test(l.abilityScoreIncrease)
    )
    .map((l) => `nv ${l.level}: "${l.abilityScoreIncrease}"`);
  if (leftovers.length) {
    note(`Colunas de atributos com texto estranho: ${leftovers.join('; ')}.`);
  }
  note(
    `archetypeBranchesOf (estado simulado): ${JSON.stringify(archetypeBranchesOf(levels))}`
  );

  console.log('== dancarino ==');
  for (const c of changes) console.log(`  ${c}`);

  const dirty =
    dirtyLevels ||
    dirtyArch ||
    dirtyCat ||
    changes.some((c) => /^(ANTES|DEPOIS)/.test(c));
  if (APPLY) {
    if (dirty) {
      for (const p of ['levels', 'archetypes', 'catalogs']) doc.markModified(p);
      await doc.save();
      console.log('\n✅ Gravado em `classes`.');
    } else {
      console.log('\nNada a mudar: já está curada.');
    }
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
