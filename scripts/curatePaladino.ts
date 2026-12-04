/**
 * Curadoria do Paladino, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curatePaladino.ts            # dry-run (padrão)
 *   npx tsx scripts/curatePaladino.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. A célula cede ao nome da característica: "Talentos do Paladino" (nv 7) →
 *    "Talentos de Paladino".
 * 2. O `level` gravado nas características segue a TABELA: o importador pôs
 *    nível 2 em tudo o que vinha depois de Cobertura (Primeiro na Batalha,
 *    Reserva Sagrada, Artes Divinas, Talentos de Paladino, Graça Sagrada,
 *    Bênção). Os cabeçalhos "Nível 6:" / "Nível 7:" colados no fim do texto
 *    anterior dizem o mesmo que a tabela.
 * 3. Limpeza: os cabeçalhos "Nível N:" colados no FIM de descrições (lixo da
 *    importação) e o ": " inicial das duas posturas do Cavaleiro Caído.
 * 4. Artes Divinas: a TABELA põe a característica no nível 6 e o texto diz
 *    7º. Onde divergem, a tabela vence: "duas no primeiro nível e mais uma a
 *    cada três" → 6, 6, 9, 12, 15, 18.
 * 5. Bênçãos (lista escondida em blocos de conteúdo: 4 patamares com nível no
 *    título, 7/10/13/16) vira a lista de escolha "Bênçãos": "duas bênçãos no
 *    7º nível e uma a cada três níveis seguintes" → 7, 7, 10, 13, 16, 19. O
 *    nível do patamar e o "deve possuir a bênção X" viram `requirement`.
 * 6. Escudo Sagrado, "Escudo Misericordioso": "escolhe três condições no 10º
 *    nível; no 12º e a cada dois níveis seguintes, mais uma" vira a lista
 *    "Condições do Escudo Misericordioso" (só quem tem a habilidade).
 * 7. Cavaleiro Caído: "Escudo Profano" e "Espada Colérica" são as posturas da
 *    habilidade Quebra-Juramento (nível 5), e ganham nível 5 (estavam sem
 *    nível e apareciam desde o 3º).
 * As listas dentro dos textos ficam intactas (nada é cortado).
 *
 * O QUE NÃO FAZ (dúbio ou sem suporte, ver relatório):
 * - Segunda "Enfraquecido" e segunda "Atordoado" das Bênçãos (nome repetido);
 * - Artes Abissais e Talentos de Cavaleiro Negro do Cavaleiro Caído (vêm de
 *   outra classe); Postura do Juramento (alternância em jogo, sem escolha);
 * - "Arquétipo" no nível 20 da tabela; "Fonte Sagrada" e "Talentos de
 *   Cavaleiro Negro" sem nível.
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import { connectDB } from '../lib/db';
import ClassModel from '../db/classes/classes';
import type ICharacterClass from '../db/classes/class.d';
import type { IClassCatalog, IClassCatalogItem } from '../db/classes/class.d';
import { featureKey } from '../db/l10n/classes';
import { describeSchedule } from '../lib/catalogPicks';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/** Célula da tabela → o nome da característica a que ela se refere. */
export const CELL_FIXES: Record<number, Record<string, string>> = {
  7: { 'Talentos do Paladino': 'Talentos de Paladino' },
};

const TRAILING_LEVEL_HEADER = /\s*\n+\s*N[ií]vel\s+\d+\s*:\s*$/;

/** Posturas do Quebra-Juramento (nível 5) estacionadas sem nível. */
const QUEBRA_JURAMENTO_LEVEL = 5;
const POSTURES = ['Escudo Profano', 'Espada Colérica'];

/* ------------------------------------------------------------------ *
 * Listas
 * ------------------------------------------------------------------ */

const ARTES = {
  pickLevels: [6, 6, 9, 12, 15, 18],
  description:
    'As artes da luz divina despertam dentro do paladino, que as invoca quando seus aliados estão em perigo. O paladino ganha duas Artes Divinas no primeiro nível da característica e mais uma a cada três níveis de paladino subsequentes. Cada Arte Divina requer 1 ponto da Reserva Sagrada para ser ativada.',
};

const BENCAOS: Omit<IClassCatalog, 'items'> = {
  name: 'Bênçãos',
  slug: 'bencaos',
  kind: 'habilidades',
  pickable: true,
  pickLevels: [7, 7, 10, 13, 16, 19],
  description:
    'No 7º nível o paladino escolhe duas bênçãos, e uma a cada três níveis seguintes. Cada bênção adiciona um efeito à Imposição das Mãos, e o alvo que for curado recebe os efeitos de todas as bênçãos do paladino. A lista cresce em patamares: Avançadas (10º nível), Superiores (13º) e Supremas (16º).',
};

/** Bloco de conteúdo → nível do patamar (o do título). */
const BENCAO_BLOCKS: { title: string; level: number }[] = [
  { title: 'Bênçãos Iniciais (nível 7)', level: 7 },
  { title: 'Bênçãos Avançadas (nível 10)', level: 10 },
  { title: 'Bênçãos Superiores (nível 13)', level: 13 },
  { title: 'Bênçãos Supremas (nível 16)', level: 16 },
];

/**
 * "Aterrorizado" pede "a bênção de Amedrontado" (e a condição Amedrontado, no
 * Escudo Misericordioso): o nome é parecido nas duas listas e o motor de trava
 * resolve por nome, então o pré-requisito fica só no texto.
 */
const AMBIGUOUS_PREREQ = ['Amedrontado'];

const MISERICORDIOSO: Omit<IClassCatalog, 'items'> = {
  name: 'Condições do Escudo Misericordioso',
  slug: 'condicoes-do-escudo-misericordioso',
  kind: 'habilidades',
  pickable: true,
  pickLevels: [10, 10, 10, 12, 14, 16, 18, 20],
  requiresArchetype: 'escudo-sagrado',
  requiresFeature: 'Escudo Misericordioso',
  description:
    'No 10º nível a escudeira sagrada escolhe três condições da lista; no 12º nível e a cada dois níveis seguintes, mais uma. Quando um aliado sob o escudo guardião receber uma condição escolhida, ela é anulada. Uma vez feita a escolha, ela é permanente.',
};

const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Linhas "Nome: efeito" (ou só "Nome") de um bloco. */
function parseLines(block: string): { name: string; text: string }[] {
  const rows: { name: string; text: string }[] = [];
  for (const raw of block.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const at = line.indexOf(':');
    if (at < 0) rows.push({ name: line, text: '' });
    else
      rows.push({
        name: line.slice(0, at).trim(),
        text: line.slice(at + 1).trim(),
      });
  }
  return rows;
}

const PREREQ_PAREN =
  /\s*\(Pré-requisito:\s*deve possuir a bênção de ([^.)]+)\.?\)/i;

function bencaoItems(
  k: ICharacterClass,
  skipped: string[]
): IClassCatalogItem[] {
  const items: IClassCatalogItem[] = [];
  const seen = new Set<string>();
  for (const { title, level } of BENCAO_BLOCKS) {
    const block = (k.contentBlocks ?? []).find((b) => b.title === title);
    if (!block) throw new Error(`Bloco "${title}" não achado.`);
    // O cabeçalho do bloco ("No 6º nível, o paladino adiciona…") não é item.
    const body = block.content.replace(/^[^\n]*:\s*\n/, '');
    for (const row of parseLines(body)) {
      if (!row.text) throw new Error(`Bênção sem texto: "${row.name}".`);
      const key = featureKey(row.name);
      if (seen.has(key)) {
        skipped.push(`${row.name} (${level})`);
        continue;
      }
      seen.add(key);
      let text = row.text;
      const prereq = PREREQ_PAREN.exec(text);
      text = text.replace(PREREQ_PAREN, '').trim();
      const needs: string[] = [];
      if (level > 7) needs.push(`Paladino ${level}`);
      const owned = prereq?.[1].trim();
      let desc = cap(text);
      if (owned && AMBIGUOUS_PREREQ.includes(owned)) {
        desc = `${desc} Pré-requisito: deve possuir a bênção de ${owned}.`;
      } else if (owned) needs.push(owned);
      items.push({
        name: row.name,
        description: desc,
        ...(needs.length ? { requirement: needs.join(', ') } : {}),
      });
    }
  }
  return items;
}

function misericordiosoItems(k: ICharacterClass): IClassCatalogItem[] {
  const arch = k.archetypes?.find((a) => a.slug === 'escudo-sagrado');
  const f = arch?.features?.find(
    (x) => featureKey(x.name) === featureKey('Escudo Misericordioso')
  );
  const text = f?.description ?? '';
  const a = text.indexOf('seguintes condições:');
  const b = text.indexOf('No 12º nível, ela adiciona:');
  const c = text.indexOf('No 12º nível e a cada dois níveis');
  if (a < 0 || b < a || c < b)
    throw new Error('Lista de condições não achada.');
  const first = parseLines(text.slice(a + 'seguintes condições:'.length, b));
  const second = parseLines(
    text.slice(b + 'No 12º nível, ela adiciona:'.length, c)
  );
  if (first.length !== 12 || second.length !== 3) {
    throw new Error(
      `Condições esperadas 12 + 3, lidas ${first.length} + ${second.length}.`
    );
  }
  const items: IClassCatalogItem[] = [];
  const push = (rows: typeof first, level?: number) => {
    for (const row of rows) {
      const needs: string[] = [];
      if (level) needs.push(`Paladino ${level}`);
      // "Exausto: … deve possuir a condição fatigado antes de escolher esta."
      const pre = /deve possuir a condição (\w+)/i.exec(row.text);
      let desc = pre ? '' : cap(row.text);
      if (pre) {
        const named = cap(pre[1]);
        if (AMBIGUOUS_PREREQ.includes(named)) {
          desc = `Pré-requisito: deve possuir a condição ${pre[1]}.`;
        } else needs.push(named);
      }
      items.push({
        name: row.name,
        ...(desc ? { description: desc } : {}),
        ...(needs.length ? { requirement: needs.join(', ') } : {}),
      });
    }
  };
  push(first);
  push(second, 12);
  return items;
}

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
          .sort(([x], [y]) => x.localeCompare(y))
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
  const doc = await ClassModel.findOne({ slug: 'paladino' });
  if (!doc) throw new Error('Classe "paladino" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];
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

  // 2. Nível das características = o da tabela.
  const tableLevel = new Map<string, number>();
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      if (g.options.length !== 1) continue;
      const key = featureKey(g.options[0].name);
      if (!tableLevel.has(key)) tableLevel.set(key, row.level);
    }
  }
  for (const f of k.features) {
    const at = tableLevel.get(featureKey(f.name));
    if (at && f.level !== undefined && f.level !== at) {
      note(`2. "${f.name}": level ${f.level} → ${at} (tabela).`);
      f.level = at;
      dirty = true;
    }
  }

  // 3. Lixo de importação.
  for (const f of k.features) {
    if (f.description && TRAILING_LEVEL_HEADER.test(f.description)) {
      f.description = f.description.replace(TRAILING_LEVEL_HEADER, '');
      note(`3. "${f.name}": cabeçalho "Nível N:" do fim do texto removido.`);
      dirty = true;
    }
  }
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? []) {
      if (f.description && TRAILING_LEVEL_HEADER.test(f.description)) {
        f.description = f.description.replace(TRAILING_LEVEL_HEADER, '');
        note(`3. ${a.slug} / "${f.name}": cabeçalho "Nível N:" removido.`);
        dirty = true;
      }
      if (f.description && /^:\s+/.test(f.description)) {
        f.description = f.description.replace(/^:\s+/, '');
        note(`3. ${a.slug} / "${f.name}": ": " inicial removido.`);
        dirty = true;
      }
    }
  }

  // 7. Posturas do Quebra-Juramento.
  const fallen = k.archetypes?.find((a) => a.slug === 'cavaleiro-caido');
  for (const name of POSTURES) {
    const f = fallen?.features?.find(
      (x) => featureKey(x.name) === featureKey(name)
    );
    if (!f) throw new Error(`Habilidade "${name}" não achada.`);
    if (f.level !== QUEBRA_JURAMENTO_LEVEL) {
      f.level = QUEBRA_JURAMENTO_LEVEL;
      dirty = true;
      note(`7. Cavaleiro Caído / "${name}": level ${QUEBRA_JURAMENTO_LEVEL}.`);
    }
  }

  // 4. Artes Divinas.
  {
    const cur = k.catalogs.find((c) => c.slug === 'artes-divinas');
    if (!cur) throw new Error('Lista "Artes Divinas" não existe.');
    const next = {
      ...JSON.parse(JSON.stringify(cur)),
      pickable: true,
      ...ARTES,
    } as IClassCatalog;
    dirty = upsert(k, next, '4') || dirty;
  }

  // 5. Bênçãos.
  {
    const skipped: string[] = [];
    const items = bencaoItems(k, skipped);
    dirty = upsert(k, { ...BENCAOS, items }, '5') || dirty;
    if (skipped.length) {
      note(
        `5. Nome repetido, só a primeira ocorrência entra: ${skipped.join('; ')}.`
      );
    }
  }

  // 6. Escudo Misericordioso.
  dirty =
    upsert(k, { ...MISERICORDIOSO, items: misericordiosoItems(k) }, '6') ||
    dirty;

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

  console.log(`== paladino ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);
  console.log(dirty ? '\nHá mudanças.' : '\nNada a mudar: já está curada.');

  if (APPLY && dirty) {
    for (const p of ['features', 'levels', 'catalogs', 'archetypes']) {
      doc.markModified(p);
    }
    await doc.save();
    console.log('Gravado em `classes` (paladino).');
  } else if (!APPLY) {
    console.log('(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto.
if (process.argv[1]?.endsWith('curatePaladino.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
