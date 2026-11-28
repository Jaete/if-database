import 'dotenv/config';
/**
 * Curadoria do Monge, só com o que o texto do fórum resolve.
 *
 *   npx tsx scripts/curateMonge.ts            # dry-run (padrão)
 *   npx tsx scripts/curateMonge.ts --apply    # grava (idempotente)
 *
 * O que faz:
 * 1. Tira o ruído da importação: o cabeçalho do grupo seguinte ("Nível 8:")
 *    colado no fim de 20 textos, espaços engolidos ("deKi", "2mpercorridos") e
 *    as marcas de negrito do fórum (NUL+B / NUL+C) que a tela mostra como "B"
 *    e "C" soltos.
 * 2. Nível de cada característica de classe e de arquétipo, pelo cabeçalho que
 *    o tópico põe (o importador deixou 17 características de classe todas no
 *    nível 7 e as 16 de arquétipo sem nível).
 * 3. A célula cede ao nome da característica: "Constituição Reforçada" (18) →
 *    "Fortitude Reforçada", "Talento de Monge" (7) → "Talentos de Monge".
 * 4. Talentos de classe: o "– Requisito: …" do começo do texto vai para
 *    `requirement` (4 formas, ver `splitTalentHead`); o "Talento de Combate",
 *    que o importador tomou por cabeçalho de grupo, volta a ser talento (como
 *    no dragoon) e os 28 talentos perdem o grupo falso.
 * 5. Listas coladas dentro de habilidades de arquétipo viram catálogos:
 *    - Estilos Marciais (Monge Selvagem): 6 estilos × 3 graus, consultável. O
 *      fórum não diz quantos graus por nível ("a cada nível de monge
 *      subsequentes"), então NÃO é de escolha.
 *    - Punhos-Habilidade (Discípulo do Punho Elemental): 6 básicas + 4 mestre;
 *      o cronograma é o da tabela "Habilidades Conhecidas" do próprio tópico.
 *      O fórum chama as dez de "Punho Elemental": o nome distintivo é DERIVADO
 *      do elemento do texto.
 * 6. Listas da classe: Técnicas Blitz sem o "Nível 8:" na descrição e sem o "– "
 *    solto; Poderes de Fúria do Monge Selvagem (nome "(Berserker)" é sobra de
 *    cópia) com cronograma 5/7/9…/19 do texto e só para quem tem a habilidade
 *    de arquétipo.
 *
 * NÃO faz (dúbio no fórum, fica como está, ver relatório): requisitos
 * "Berserker N" dos poderes de fúria (o texto copiado diz Berserker; não trava
 * por nível no monge), Precisão Mortal/Letal (o texto do monge é coerente
 * consigo), Esquiva Sobrenatural no nível 12 (a tabela não tem vaga de
 * arquétipo ali), ritmo de Talentos de Monge ("a cada 1 nível", máx. 9),
 * habilidades Praticada/Aperfeiçoada (escolher entre as já conhecidas).
 */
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
import { archetypePickOf, featureKey } from '../db/l10n/classes';
import { describeSchedule } from '../lib/catalogPicks';
import { isStackableTalent } from '../lib/stackableTalent';
import {
  classNameVariants,
  talentRequiredLevel,
} from '../lib/talentRequirement';

const APPLY = process.argv.includes('--apply');
const out: string[] = [];
const note = (s: string) => out.push(s);

/** "\n\nNível 6:" no fim do texto: o cabeçalho do grupo seguinte. */
export const GLUED_HEADER = /\s*\n\s*N[ií]vel\s+(\d+)\s*:?\s*$/;

/* ------------------------------------------------------------------ *
 * Ruído de texto
 * ------------------------------------------------------------------ */

const TEXT_FIXES: [string, string][] = [
  ['golpes deKi', 'golpes de Ki'],
  ['reservatório deKi', 'reservatório de Ki'],
  ['1 ponto deKia cada', '1 ponto de Ki a cada'],
  ['Para cada 2mpercorridos', 'Para cada 2m percorridos'],
  ['em 4ou mais', 'em 4 ou mais'],
];

/**
 * O importador deixa as marcas de negrito do fórum no texto: "\0B" abre e
 * "\0C" fecha ("estado \0BPesado\0C nos alvos", 66 pares no monge). Na tela
 * elas aparecem como "B" e "C" soltos.
 */
export const BOLD_MARKS = /\u0000[BC]/g;

export function cleanText(text: string): string {
  let next = text;
  if (BOLD_MARKS.test(next)) {
    BOLD_MARKS.lastIndex = 0;
    // "4\0Bou mais" (sem espaço antes da marca) não pode virar "4ou mais".
    next = next
      .replace(/([\p{L}\p{N}])\u0000B/gu, '$1 ')
      .replace(BOLD_MARKS, '')
      .replace(/[ \t]{2,}/g, ' ');
  }
  BOLD_MARKS.lastIndex = 0;
  for (const [from, to] of TEXT_FIXES) next = next.split(from).join(to);
  return next;
}

/* ------------------------------------------------------------------ *
 * Níveis
 * ------------------------------------------------------------------ */

/** Nível de cada característica de classe: o do cabeçalho do tópico. */
export const CLASS_LEVELS: Record<string, number> = {
  Bodybuilding: 1,
  'Rajada de Golpes': 1,
  'Chute Voador': 2,
  'Artes Marciais': 2,
  'Sabedoria Marcial': 6,
  Asceta: 6,
  'Reservatório de Ki': 6,
  'Talentos de Monge': 7,
  'Técnicas de Blitz': 7,
  Impulso: 8,
  'Flexibilidade de Estilo': 8,
  'Contra-Postura': 11,
  Zen: 11,
  'Relâmpago Engraxado': 13,
  'Corpo de Diamante': 13,
  'Golpes Sem Forma': 16,
  'Fonte de Vida': 16,
  'Fortitude Reforçada': 18,
  'Pés Velozes': 18,
  'Força Interior': 19,
  'Eu Perfeito': 20,
};

/**
 * Nível das habilidades de arquétipo. A primeira de cada arquétipo não tem
 * cabeçalho: é a do nível 3 (escolha de arquétipo da tabela).
 */
export const ARCH_LEVELS: Record<string, Record<string, number>> = {
  'discipulo-do-punho-elemental': {
    'Punhos-Habilidade': 3,
    'Reservatório Superior de Ki': 3,
    'Habilidade Praticada': 5,
    'Habilidade Aperfeiçoada': 10,
  },
  'monge-pele-de-ferro': {
    'Pele de Ferro': 3,
    'Duro como Aço': 5,
    'Vontade Reforçada': 10,
    'Pé Firme': 15,
    Inquebrável: 20,
  },
  'monge-selvagem': {
    Fúria: 3,
    'Poderes de Fúria': 5,
    'Maestria em Estilos Marciais': 10,
    'Esquiva Sobrenatural': 12,
    'Fúria Maior': 15,
    'Fúria Incansável': 17,
    'Fúria Poderosa': 20,
  },
};

/** A célula cede ao nome da característica. nível → { célula → nome }. */
export const CELL_RENAMES: Record<number, Record<string, string>> = {
  7: { 'Talento de Monge': 'Talentos de Monge' },
  18: { 'Constituição Reforçada': 'Fortitude Reforçada' },
};

/* ------------------------------------------------------------------ *
 * Talentos: o começo do texto
 * ------------------------------------------------------------------ */

export interface IHeadSplit {
  requirement?: string;
  description: string;
}

/**
 * O texto dos talentos do monge começa com "– " e uma destas formas:
 *   "– Requisito(s): X\nTexto"          → requirement X
 *   "– (—)\nTexto"                      → sem requisito
 *   "– Requer o recurso de classe X.\n" → requirement "recurso de classe X"
 *   "– Técnica de blitz X. Texto"       → requirement "técnica de blitz X"
 *   "– Texto"                           → sem requisito
 * Devolve `null` se o texto não começa com o travessão (já curado).
 */
export function splitTalentHead(text: string): IHeadSplit | null {
  if (!/^\s*[–—]\s*/.test(text)) return null;
  const body = text.replace(/^\s*[–—]\s*/, '');
  const none = /^\(\s*[—–-]\s*\)\s*\n+/.exec(body);
  if (none) return { description: body.slice(none[0].length).trim() };
  const header = /^Requisitos?\s*:\s*([^\n]+?)\s*\n+/i.exec(body);
  if (header) {
    return {
      requirement: header[1].trim(),
      description: body.slice(header[0].length).trim(),
    };
  }
  const resource = /^Requer o recurso de classe\s+([^.\n]+?)\.\s*\n+/i.exec(
    body
  );
  if (resource) {
    return {
      requirement: `recurso de classe ${resource[1].trim()}`,
      description: body.slice(resource[0].length).trim(),
    };
  }
  const blitz = /^(T[ée]cnica de blitz\s+[^.\n]+?)\.\s+/i.exec(body);
  if (blitz) {
    return {
      requirement: blitz[1].trim().replace(/^T/, 't'),
      description: body.slice(blitz[0].length).trim(),
    };
  }
  return { description: body.trim() };
}

/* ------------------------------------------------------------------ *
 * Estilos Marciais (Monge Selvagem)
 * ------------------------------------------------------------------ */

const STYLES = ['Macaco', 'Urso', 'Touro', 'Pantera', 'Tigre', 'Dragão'];
const TIERS = ['Novato', 'Perito', 'Mestre'] as const;

export const STYLES_FEATURE = 'Maestria em Estilos Marciais';
const STYLES_BRIDGE =
  'Os estilos e seus três graus estão na lista Estilos Marciais.';
const STYLES_CATALOG = {
  name: 'Estilos Marciais',
  slug: 'estilos-marciais',
  kind: 'habilidades' as const,
  pickable: false,
  requiresArchetype: 'monge-selvagem',
  requiresFeature: STYLES_FEATURE,
  description:
    'Estilos marciais baseados em formas de combate animal: Macaco, Urso, Touro, Pantera, Tigre e Dragão. Cada estilo tem três graus (Novato, Perito e Mestre), adquiridos em ordem. Para escolher o estilo do Dragão, o monge selvagem deve ser Mestre em pelo menos um outro estilo marcial.',
};

/** Parte o bloco "Estilo Marcial do X: …\n\nNovato: …\n\nPerito: …\n\nMestre: …". */
export function parseStyles(block: string): IClassCatalogItem[] {
  const lines = block.split('\n');
  const items: IClassCatalogItem[] = [];
  let style = '';
  let blurb = '';
  let tier: (typeof TIERS)[number] | null = null;
  let buf: string[] = [];
  const flush = () => {
    if (!tier) return;
    const body = buf.join('\n').trim();
    const name = `${style} ${tier}`;
    const requirement =
      tier === 'Perito'
        ? `${style} Novato`
        : tier === 'Mestre'
          ? `${style} Perito`
          : style === 'Dragão'
            ? STYLES.filter((s) => s !== 'Dragão')
                .map((s) => `${s} Mestre`)
                .join(', ')
                .replace(/, ([^,]+)$/, ' ou $1')
            : undefined;
    items.push({
      name,
      description: tier === 'Novato' ? `${blurb}\n\n${body}`.trim() : body,
      ...(requirement ? { requirement } : {}),
    });
    tier = null;
    buf = [];
  };
  for (const line of lines) {
    const head = /^Estilo Marcial d[oa]\s+(.+?)\s*:\s*(.*)$/.exec(line.trim());
    const t = /^(Novato|Perito|Mestre)\s*:\s*(.*)$/.exec(line.trim());
    if (head) {
      flush();
      style = head[1].trim();
      blurb = head[2].trim();
    } else if (t && style) {
      flush();
      tier = t[1] as (typeof TIERS)[number];
      buf = [t[2]];
    } else if (tier) {
      buf.push(line);
    }
  }
  flush();
  return items;
}

/* ------------------------------------------------------------------ *
 * Punhos-Habilidade (Discípulo do Punho Elemental)
 * ------------------------------------------------------------------ */

export const FIST_FEATURE = 'Habilidade Aperfeiçoada';
const FIST_ABILITY_FEATURE = 'Punhos-Habilidade';
const FIST_BRIDGE =
  'As habilidades de punho estão na lista Punhos-Habilidade, cada uma com os efeitos de Praticada e de Aperfeiçoada.';

/** Nome DERIVADO do elemento (o fórum chama as dez de "Punho Elemental"). */
const FIST_NAMES: { name: string; words: RegExp }[] = [
  { name: 'Punho Elemental de Terra', words: /poder da terra/i },
  { name: 'Punho Elemental de Vento', words: /poder do vento/i },
  { name: 'Punho Elemental de Fogo', words: /poder do fogo/i },
  { name: 'Punho Elemental de Gelo', words: /poder do gelo/i },
  { name: 'Punho Elemental de Água', words: /poder da água/i },
  { name: 'Punho Elemental de Relâmpago', words: /poder do relâmpago/i },
  {
    name: 'Punho Elemental de Terra e Fogo',
    words: /poder da terra e do fogo/i,
  },
  {
    name: 'Punho Elemental de Gelo e Relâmpago',
    words: /poder do gelo e do relâmpago/i,
  },
  {
    name: 'Punho Elemental de Água e Vento',
    words: /poder da água e do vento/i,
  },
  {
    name: 'Punho Elemental de Todos os Elementos',
    words: /poder de todos os elementos/i,
  },
];

/** Habilidades conhecidas por nível de monge, da tabela do tópico. */
const FIST_TABLE = [2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8, 9];
const FIST_FIRST = 3; // o arquétipo abre no 3º nível

/** Níveis de escolha: a tabela dá o total conhecido; cada aumento é uma escolha. */
export function fistPickLevels(): number[] {
  const levels: number[] = [];
  let known = 0;
  for (let lv = FIST_FIRST; lv <= 20; lv += 1) {
    const total = FIST_TABLE[lv - 1];
    while (known < total) {
      levels.push(lv);
      known += 1;
    }
  }
  return levels;
}

const FIST_CATALOG = {
  name: 'Punhos-Habilidade',
  slug: 'punhos-habilidade',
  kind: 'habilidades' as const,
  pickable: true,
  requiresArchetype: 'discipulo-do-punho-elemental',
  requiresFeature: FIST_ABILITY_FEATURE,
  description:
    'Habilidades de punho do discípulo do Punho Elemental. Quantas ele conhece por nível está na tabela de Punhos-Habilidade (3 no 3º nível, mais uma no 5º, 8º, 11º, 14º, 17º e 20º). O fórum chama todas de "Punho Elemental": o nome de cada uma indica o elemento. A partir do 5º nível o discípulo pode dar a uma delas o efeito de Praticada e, a partir do 10º, o de Aperfeiçoada.',
};

/** Parte o texto em blocos "Habilidade de Punho: Punho Elemental (X)". */
export function parseFists(text: string): {
  intro: string;
  items: IClassCatalogItem[];
} {
  const marks = [...text.matchAll(/(?:^|\n)Habilidade de Punho:[^\n]*/g)];
  if (marks.length === 0) return { intro: text.trim(), items: [] };
  const intro = text.slice(0, marks[0].index).trim();
  const items = marks.map((m, i) => {
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < marks.length ? (marks[i + 1].index ?? 0) : text.length;
    let body = text.slice(start, end).replace(/^\n+/, '').trim();
    const pre = /^Pr[eé]-?requisitos?\s*:\s*([^\n]+)\n+/i.exec(body);
    let requirement: string | undefined;
    if (pre) {
      requirement = pre[1].trim();
      body = body.slice(pre[0].length).trim();
    }
    return {
      name: FIST_NAMES[i]?.name ?? `(item ${i + 1})`,
      description: body,
      ...(requirement ? { requirement } : {}),
    };
  });
  return { intro, items };
}

/* ------------------------------------------------------------------ *
 * Execução
 * ------------------------------------------------------------------ */

const stripDash = (s: string) => s.replace(/^\s*[–—]\s+/, '');

async function main() {
  await connectDB();
  const doc = await ClassModel.findOne({ slug: 'monge' });
  if (!doc) throw new Error('Classe "monge" não existe.');
  const k = doc as unknown as ICharacterClass;
  k.features = k.features ?? [];
  k.catalogs = k.catalogs ?? [];
  k.talents = k.talents ?? [];
  const byKey = (list: IClassFeature[] | undefined, name: string) =>
    (list ?? []).find((f) => featureKey(f.name) === featureKey(name));

  // ---- 1. ruído ------------------------------------------------------
  const tidy = (where: string, f: { name: string; description?: string }) => {
    const before = f.description ?? '';
    let text = before;
    const m = GLUED_HEADER.exec(text);
    if (m) text = text.replace(GLUED_HEADER, '');
    const cleaned = cleanText(text);
    if (cleaned !== before) {
      f.description = cleaned;
      note(
        `1. ${where} · ${f.name}:${m ? ` "Nível ${m[1]}:" tirado do fim;` : ''}${cleaned !== text ? ' ruído de texto limpo.' : ''}`
      );
    }
  };
  for (const f of k.features) tidy('classe', f);
  for (const a of k.archetypes ?? []) {
    for (const f of a.features ?? []) tidy(a.name, f);
  }
  for (const t of k.talents) {
    const cleaned = cleanText(t.description ?? '');
    if (cleaned !== (t.description ?? '')) {
      t.description = cleaned;
      note(`1. Talento "${t.name}": ruído de texto limpo.`);
    }
  }

  // ---- 2. níveis -----------------------------------------------------
  const classNames = new Set(k.features.map((f) => f.name));
  const missingClass = Object.keys(CLASS_LEVELS).filter(
    (n) => !classNames.has(n)
  );
  const extraClass = [...classNames].filter((n) => !(n in CLASS_LEVELS));
  if (missingClass.length || extraClass.length) {
    throw new Error(
      `As características da classe mudaram. Faltam: [${missingClass}] · sem nível: [${extraClass}].`
    );
  }
  for (const f of k.features) {
    const level = CLASS_LEVELS[f.name];
    if (f.level === level) continue;
    note(`2. classe · ${f.name}: nível ${f.level ?? 'vazio'} → ${level}.`);
    f.level = level;
  }
  for (const a of k.archetypes ?? []) {
    const levels = ARCH_LEVELS[a.slug];
    if (!levels) throw new Error(`Arquétipo "${a.slug}" sem mapa de níveis.`);
    const names = new Set((a.features ?? []).map((f) => f.name));
    const missing = Object.keys(levels).filter((n) => !names.has(n));
    const extra = [...names].filter((n) => !(n in levels));
    if (missing.length || extra.length) {
      throw new Error(
        `${a.name}: as habilidades mudaram. Faltam: [${missing}] · sem nível: [${extra}].`
      );
    }
    for (const f of a.features ?? []) {
      const level = levels[f.name];
      if (f.level === level) continue;
      note(`2. ${a.name} · ${f.name}: nível ${f.level ?? 'vazio'} → ${level}.`);
      f.level = level;
    }
  }

  // ---- 3. a célula cede ---------------------------------------------
  for (const row of k.levels ?? []) {
    const map = CELL_RENAMES[row.level];
    if (!map) continue;
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        const to = map[o.name];
        if (!to) continue;
        note(`3. Nível ${row.level}: célula "${o.name}" → "${to}".`);
        o.name = to;
      }
    }
    row.features = (row.features ?? []).map((n) => map[n] ?? n);
  }

  // ---- 4. talentos ---------------------------------------------------
  const names = classNameVariants(k.name, k.aliases);
  const groupHead = k.talents.find(
    (t) => t.group === 'Talento de Combate' && t.unlock
  );
  if (groupHead && !k.talents.some((t) => t.name === 'Talento de Combate')) {
    const text = (groupHead.unlock ?? '')
      .replace(/^\s*\(\s*[—–-]\s*\)\s*\n+/, '')
      .trim();
    const at = k.talents.indexOf(groupHead);
    k.talents.splice(at, 0, {
      name: 'Talento de Combate',
      description: text,
      tables: [],
      stackable: false,
    } as ITalent);
    note(
      `4. Talento "Talento de Combate" restaurado (o importador o tomou por cabeçalho de grupo): "${text}"`
    );
  }
  let ungrouped = 0;
  for (const t of k.talents) {
    if (t.group) {
      // Num subdocumento do Mongoose, `delete` não tira o campo do banco.
      t.group = undefined;
      t.unlock = undefined;
      ungrouped += 1;
    }
    const head = splitTalentHead(t.description ?? '');
    if (!head) continue;
    t.description = head.description;
    if (head.requirement && !t.requirement) t.requirement = head.requirement;
    note(
      `4. Talento "${t.name}": ${t.requirement ? `requirement "${t.requirement}" (nível lido: ${talentRequiredLevel(t, names) || 'nenhum'})` : 'sem requisito'}${isStackableTalent(t.description) ? '; repetível pelo texto' : ''}.`
    );
  }
  if (ungrouped) {
    note(
      `4. ${ungrouped} talentos perderam o grupo falso "Talento de Combate".`
    );
  }

  // ---- 5a. Estilos Marciais -----------------------------------------
  const sel = (k.archetypes ?? []).find((a) => a.slug === 'monge-selvagem');
  const maestria = sel?.features?.find((f) => f.name === STYLES_FEATURE);
  if (!maestria) throw new Error(`"${STYLES_FEATURE}" não existe.`);
  let styles = k.catalogs.find((c) => c.slug === STYLES_CATALOG.slug);
  const sCut = (maestria.description ?? '').search(
    /\n\s*Estilo Marcial d[oa]\s/
  );
  if (sCut >= 0) {
    const text = maestria.description ?? '';
    const items = parseStyles(text.slice(sCut));
    if (items.length !== STYLES.length * TIERS.length) {
      throw new Error(
        `Esperava ${STYLES.length * TIERS.length} graus de estilo, achei ${items.length}.`
      );
    }
    styles = { ...STYLES_CATALOG, items } as IClassCatalog;
    const i = k.catalogs.findIndex((c) => c.slug === STYLES_CATALOG.slug);
    if (i >= 0) k.catalogs[i] = styles;
    else k.catalogs.push(styles);
    maestria.description = `${text.slice(0, sCut).trimEnd()}\n\n${STYLES_BRIDGE}`;
    note(
      `5. Lista "${STYLES_CATALOG.name}" criada com ${items.length} graus (${items.map((x) => x.name).join(', ')}); texto-ponte na habilidade.`
    );
  } else if (styles) {
    note(
      `5. Lista "${STYLES_CATALOG.name}": já existe (${styles.items?.length} itens).`
    );
  } else {
    throw new Error('Estilos Marciais não achados em texto nem em lista.');
  }

  // ---- 5b. Punhos-Habilidade ----------------------------------------
  const disc = (k.archetypes ?? []).find(
    (a) => a.slug === 'discipulo-do-punho-elemental'
  );
  const aperf = disc?.features?.find((f) => f.name === FIST_FEATURE);
  if (!aperf) throw new Error(`"${FIST_FEATURE}" não existe.`);
  let fists = k.catalogs.find((c) => c.slug === FIST_CATALOG.slug);
  if (/(?:^|\n)Habilidade de Punho:/.test(aperf.description ?? '')) {
    const { intro, items } = parseFists(aperf.description ?? '');
    if (items.length !== FIST_NAMES.length) {
      throw new Error(
        `Esperava ${FIST_NAMES.length} habilidades de punho, achei ${items.length}.`
      );
    }
    items.forEach((item, i) => {
      if (!FIST_NAMES[i].words.test(item.description ?? '')) {
        throw new Error(
          `A habilidade ${i + 1} ("${item.name}") não cita "${FIST_NAMES[i].words.source}".`
        );
      }
    });
    const pickLevels = fistPickLevels();
    fists = { ...FIST_CATALOG, pickLevels, items } as IClassCatalog;
    const i = k.catalogs.findIndex((c) => c.slug === FIST_CATALOG.slug);
    if (i >= 0) k.catalogs[i] = fists;
    else k.catalogs.push(fists);
    aperf.description = `${intro}\n\n${FIST_BRIDGE}`;
    note(
      `5. Lista "${FIST_CATALOG.name}" criada com ${items.length} habilidades (${items.map((x) => x.name).join('; ')}); texto-ponte na habilidade.`
    );
  } else if (fists) {
    note(
      `5. Lista "${FIST_CATALOG.name}": já existe (${fists.items?.length} itens).`
    );
  } else {
    throw new Error('Habilidades de punho não achadas em texto nem em lista.');
  }

  // ---- 6. listas da classe ------------------------------------------
  const blitz = k.catalogs.find((c) => c.slug === 'tecnicas-blitz');
  if (!blitz) throw new Error('Lista "Técnicas Blitz" não existe.');
  const furia = k.catalogs.find(
    (c) =>
      c.slug === 'habilidades-de-furia-berserker' ||
      c.slug === 'poderes-de-furia'
  );
  if (!furia) throw new Error('Lista de poderes de fúria não existe.');

  for (const cat of [blitz, furia]) {
    const before = cat.description ?? '';
    const m = GLUED_HEADER.exec(before);
    if (m) {
      cat.description = before.replace(GLUED_HEADER, '');
      note(`6. "${cat.name}": "Nível ${m[1]}:" tirado do fim da descrição.`);
    }
    cat.description = cleanText(cat.description ?? '');
    let dashes = 0;
    for (const item of cat.items ?? []) {
      const d = item.description ?? '';
      const clean = cleanText(/^\s*[—–]\s+/.test(d) ? stripDash(d) : d);
      if (clean !== d) {
        item.description = clean;
        dashes += 1;
      }
    }
    if (dashes)
      note(`6. "${cat.name}": ${dashes} itens sem o travessão solto/ruído.`);
  }

  // As listas novas nasceram de texto já limpo; esta passada pega o resto.
  for (const cat of k.catalogs) {
    for (const item of cat.items ?? []) {
      const clean = cleanText(item.description ?? '');
      if (clean !== (item.description ?? '')) {
        item.description = clean;
        note(`6. "${cat.name}" · ${item.name}: ruído de texto limpo.`);
      }
    }
  }

  if (furia.name !== 'Poderes de Fúria') {
    note(`6. Lista "${furia.name}" → "Poderes de Fúria" (nome; o slug fica).`);
    furia.name = 'Poderes de Fúria';
  }
  const furiaLevels = [5, 7, 9, 11, 13, 15, 17, 19];
  if (JSON.stringify(furia.pickLevels) !== JSON.stringify(furiaLevels)) {
    furia.pickLevels = furiaLevels;
    note(
      '6. Poderes de Fúria: cronograma 5, 7, 9, 11, 13, 15, 17, 19 (texto: 5º e a cada dois níveis).'
    );
  }
  if (furia.pickable !== true) furia.pickable = true;
  if (furia.requiresFeature !== 'Poderes de Fúria') {
    furia.requiresFeature = 'Poderes de Fúria';
    note(
      '6. Poderes de Fúria: só vale com a habilidade de arquétipo "Poderes de Fúria".'
    );
  }

  // ---- conferências --------------------------------------------------
  const keys = new Set(k.features.map((f) => featureKey(f.name)));
  const orphans: string[] = [];
  for (const row of k.levels ?? []) {
    for (const g of row.grants ?? []) {
      for (const o of g.options) {
        if (archetypePickOf(o.name)) continue;
        if (/\btalentos?\b/.test(featureKey(o.name))) continue;
        if (/atributo/.test(featureKey(o.name))) continue;
        if (!keys.has(featureKey(o.name))) {
          orphans.push(`nv ${row.level}: ${o.name}`);
        }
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
      `Conferência: lista "${c.name}" (${c.items?.length ?? 0} itens) pickable=${c.pickable ?? 'texto'}, cronograma [${describeSchedule(c) || 'nenhum'}]${c.requiresArchetype ? `, arquétipo ${c.requiresArchetype}` : ''}${c.requiresFeature ? `, habilidade "${c.requiresFeature}"` : ''}.`
    );
  }
  const stray = [
    ...k.features,
    ...(k.archetypes ?? []).flatMap((a) => a.features ?? []),
  ].filter(
    (f) =>
      GLUED_HEADER.test(f.description ?? '') ||
      /\u0000/.test(f.description ?? '')
  );
  if (stray.length) {
    note(`AVISO: ruído que sobrou em: ${stray.map((f) => f.name).join(', ')}.`);
  }
  void byKey;

  console.log(`== monge ${APPLY ? '(APPLY)' : '(dry-run)'} ==`);
  for (const l of out) console.log(`  ${l}`);

  if (APPLY) {
    for (const p of [
      'features',
      'archetypes',
      'levels',
      'talents',
      'catalogs',
    ]) {
      doc.markModified(p);
    }
    await doc.save();
    console.log('\nGravado em `classes` (monge).');
  } else {
    console.log('\n(dry-run: nada foi gravado. Rode com --apply para gravar.)');
  }
  await mongoose.disconnect();
}

// Só roda ao ser chamado direto: o teste importa as funções puras.
if (process.argv[1]?.endsWith('curateMonge.ts')) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
