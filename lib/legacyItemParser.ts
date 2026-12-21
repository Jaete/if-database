import type { ItemSlot } from '../db/items/item.d';
import type { IItemView } from './itemCatalog';
import {
  backpackWithout,
  fitsSlot,
  readSlot,
  SLOT_KEYS,
  type Equipment,
} from './sheetItems';

/**
 * Leitor do texto de itens das fichas antigas do fórum: quebra o texto de um
 * espaço ou da mochila em entradas, extrai nome, quantidade, refino, tier e
 * nome próprio, e casa cada entrada com o catálogo. Puro, sem banco nem React.
 *
 * Só PROPÕE. Nada aqui grava: quem aplica (depois da aprovação da staff) passa
 * por `sanitizeEquipment`. Sem casamento confiável a entrada fica nas
 * Anotações; nunca se inventa item.
 */

// ─── Tipos ─────────────────────────────────────────────────────────────────

export type LegacyTarget = ItemSlot | 'inventory' | 'notes';
export type LegacyBand = 'high' | 'doubt' | 'none';

/** Onde a proposta de espaço nasceu: rótulo do texto ("Cabeça:") ou inferência. */
export type SlotBasis = 'label' | 'slot-field' | 'inferred';

export interface ILegacyProposal {
  /** A linha de cabeça como está no texto. */
  raw: string;
  /** Todas as linhas do texto que a entrada ocupa (cabeça + detalhes). */
  lines: string[];
  /** O cabeçalho da seção ("Armas:") a que a entrada pertence, na mochila. */
  headerLine?: string | null;
  /** De onde veio: a mochila ou o espaço cujo texto foi lido. */
  source: 'backpack' | ItemSlot;
  match: string | null;
  itemName: string | null;
  confidence: number;
  band: LegacyBand;
  qty: number;
  refine: number;
  customName?: string;
  target: LegacyTarget;
  slotBasis?: SlotBasis;
  reason: string;
  warnings: string[];
  /** Palpites abaixo do corte: nunca aplicados, só para a staff olhar. */
  candidates: { name: string; confidence: number }[];
}

export interface ILegacyEntry {
  raw: string;
  lines: string[];
  details: string[];
  section: SectionKind | null;
  /** A linha do cabeçalho da seção ("Armas:"), para sair junto quando esvazia. */
  headerLine: string | null;
  slotHint: ItemSlot | null | 'unknown-slot';
  slotLabel?: string;
  kind: 'item' | 'gil';
  name: string;
  qty: number;
  refine: number;
  tier: string | null;
  formula: string | null;
  price: number | null;
  /** Textos entre colchetes/parênteses que podem ser o nome do catálogo. */
  alt: string[];
}

type SectionKind =
  'weapons' | 'armor' | 'potions' | 'misc' | 'cosmetic' | 'drops' | 'special';

// ─── Normalização ──────────────────────────────────────────────────────────

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const STOP = new Set([
  'de',
  'da',
  'do',
  'das',
  'dos',
  'e',
  'a',
  'o',
  'as',
  'os',
  'um',
  'uma',
  'uns',
  'umas',
  'the',
  'of',
  'c',
  'com',
  'par',
]);

const singular = (token: string) => {
  if (token.length <= 3) return token;
  if (token.endsWith('oes') || token.endsWith('aes')) {
    return `${token.slice(0, -3)}ao`;
  }
  if (token.endsWith('ns')) return `${token.slice(0, -2)}m`;
  if (token.endsWith('ais')) return `${token.slice(0, -3)}al`;
  if (token.endsWith('ss')) return token;
  if (token.endsWith('s')) return token.slice(0, -1);
  return token;
};

/** Os termos de um nome: sem acento, sem artigo, no singular. */
export const nameTokens = (text: string): string[] =>
  fold(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !STOP.has(t))
    .map(singular);

const keyOf = (text: string) => nameTokens(text).join(' ');
const squash = (text: string) => nameTokens(text).join('');

// Tradução de termos que a staff escreve em português para o nome em inglês do
// catálogo. Só entra aqui o que apareceu nas fichas ou é o par óbvio.
const PT_EN: Record<string, string> = {
  rapieira: 'rapier',
  rapido: 'swift',
  rapida: 'swift',
  espada: 'sword',
  curto: 'short',
  curta: 'short',
  longo: 'long',
  longa: 'long',
  escudo: 'shield',
  armadura: 'armor',
  arco: 'bow',
  cajado: 'staff',
  machado: 'axe',
  lanca: 'lance',
  faca: 'knife',
  adaga: 'dagger',
  bastao: 'rod',
  couro: 'leather',
  seda: 'silk',
  prata: 'silver',
  ouro: 'gold',
  ferro: 'iron',
  veste: 'vest',
  pocao: 'potion',
  antidoto: 'antidote',
  eter: 'ether',
  bandagem: 'bandage',
  pacote: 'kit',
};

// Apelidos que não se explicam por tradução termo a termo.
const ALIASES: Record<string, string> = {
  'dardo sonifero': 'Dream Darts',
  'agua benta': 'Holy Water',
  colirio: 'Eye Drops',
  tonico: 'Tonic',
  tintura: 'Tincture',
  'lagrima cronos': 'Chronos Tear',
  'kit primeiro socorro': 'Kit de Primeiros Socorros',
};

// ─── Quebra do texto em entradas ───────────────────────────────────────────

const HEADERS: [RegExp, SectionKind][] = [
  [/^armas?$/, 'weapons'],
  [/^armaduras?$/, 'armor'],
  [/^pocoes$|^pocao$|^consumiveis$/, 'potions'],
  [
    /^diversos$|^itens$|^inventario$|^mochila$|^equipamentos?$|^outros$/,
    'misc',
  ],
  [/^cosmeticos?$/, 'cosmetic'],
  [/^drops?$/, 'drops'],
  [/^especiais$|^itens especiais$/, 'special'],
];

const DETAIL_LABEL =
  /^(valor|preco|custo|dano|defesa|descricao|efeito|efeitos|propriedades?|colateral|efeito colateral|restaura|alcance|requisito|peso|raridade|usos?|duracao|observacao)\s*:/;
const DETAIL_STANDALONE =
  /^(uso unico|item de craft|item de missao|consumivel)\.?$/;
// Propriedades de arma coladas pela importação ("Rod of Darkness:; Mágico; ...").
const PROPERTY_WORD =
  /^(magico|duas maos|pesad[oa]|leve|acuidade|versatil|alcance|arremesso|municao|especial|projetil magico)$/;
const RULE_LINE = /^[-–—_=*\s]{3,}$/;
const BULLET = /^\s*(?:[-•*·]\s+|\d+[.)]\s+)/;

const SLOT_LABELS: [RegExp, ItemSlot][] = [
  [/^cabeca$|^capacete$|^elmo$/, 'head'],
  [/^peito$|^torso$|^armadura$|^corpo$/, 'torso'],
  [/^pernas?$/, 'legs'],
  [/^pes$|^botas?$/, 'feet'],
  [/^mao principal$|^braco direito$|^mao direita$|^arma$/, 'hand'],
  [/^mao secundaria$|^braco esquerdo$|^mao esquerda$|^escudo$/, 'offhand'],
];

function slotFromLabel(label: string): ItemSlot | 'unknown-slot' | null {
  const key = fold(label).trim();
  for (const [re, slot] of SLOT_LABELS) if (re.test(key)) return slot;
  const acc = /^acessorio\s*(\d+)?$/.exec(key);
  if (acc) {
    const n = Number(acc[1] ?? 1);
    if (n === 1) return 'accessory1';
    if (n === 2) return 'accessory2';
    return 'unknown-slot';
  }
  return null;
}

const NUMBER_WORDS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
};
const UNITS = new Set([
  'kg',
  'g',
  'm',
  'cm',
  'metro',
  'metros',
  'ml',
  'l',
  'gil',
  'po',
]);

const FORMULA =
  /^(?:ca\s*)?\+?\s*(?:\d*d\d+|\d+)(?:\s*[+-]\s*(?:\d+|\d*d\d+|[a-z]{2,3}|modificador [a-z]{2,3}|mod\.? [a-z]{2,3}|\*))*\s*$/;

const TIER_ORDER = ['F', 'E', 'D', 'C', 'B', 'A', 'S', 'SS', 'SSS'];
const tierFrom = (value: string): string | null => {
  const v = value.trim().toUpperCase();
  if (/^[1-7]$/.test(v)) return TIER_ORDER[Number(v) - 1];
  return TIER_ORDER.includes(v) ? v : null;
};

const isShortName = (line: string) =>
  line.length <= 40 && !/[()[\]:]/.test(line);

const looksLikeDescription = (line: string) =>
  line.length >= 45 &&
  (/[.]$/.test(line) ||
    /\(\s*[\d.]+\s*gil\s*\)\.?$/i.test(line) ||
    (line.match(/,/g) ?? []).length >= 2);

/** O texto de uma entrada de cabeça (sem rótulo de espaço): nome e metadados. */
function readHead(
  rawHead: string
): Omit<
  ILegacyEntry,
  | 'raw'
  | 'lines'
  | 'details'
  | 'section'
  | 'headerLine'
  | 'slotHint'
  | 'slotLabel'
  | 'kind'
> {
  let text = rawHead.replace(BULLET, '').trim();
  text = text.replace(/:\s*$/, '');
  let qty = 0;
  let refine = 0;
  let tier: string | null = null;
  let formula: string | null = null;
  const alt: string[] = [];

  // Colchetes e parênteses: número = quantidade, fórmula, tier, ou o resto.
  text = text.replace(/[[(]([^[\]()]*)[\])]/g, (_whole, inner: string) => {
    const body = inner.trim();
    const f = fold(body);
    if (/^\d+$/.test(f)) {
      if (!qty) qty = Number(f);
      return ' ';
    }
    const t = /^(?:tier|rank)\s*([a-z]|\d)$/.exec(f) ?? /^([sabcdef])$/.exec(f);
    if (t && tierFrom(t[1])) {
      tier = tierFrom(t[1]);
      return ' ';
    }
    if (FORMULA.test(f)) {
      formula ??= body;
      return ' ';
    }
    if (body) alt.push(body);
    return ' ';
  });

  const tierMatch = /[,\s]*\b(?:tier|rank)\s*([A-Za-z]|\d)\b/i.exec(text);
  if (tierMatch && tierFrom(tierMatch[1])) {
    tier ??= tierFrom(tierMatch[1]);
    text = text.replace(tierMatch[0], ' ');
  }

  text = text
    .replace(/\s+/g, ' ')
    .replace(/[,.\s]+$/, '')
    .trim();

  // "Nome: descrição" e "Nome - descrição": o que vem depois não é nome.
  const split = /^(.{2,60}?)(?::\s+|\s+[-–—]\s+)(.+)$/.exec(text);
  if (split) {
    alt.push(split[2].trim());
    text = split[1].trim();
  }

  // Quantidade: "x3", "3x", "×3", "Seis Dream Darts", "10 Pitons".
  let m = /^(.+?)\s*[x×]\s*(\d+)$/i.exec(text);
  if (m) {
    qty ||= Number(m[2]);
    text = m[1].trim();
  }
  m = /^(\d+)\s*[x×]\s*(.+)$/i.exec(text);
  if (m) {
    qty ||= Number(m[1]);
    text = m[2].trim();
  }
  m = /^(\d+)\s+(\S.*)$/.exec(text);
  if (m && !UNITS.has(fold(m[2].split(' ')[0]))) {
    qty ||= Number(m[1]);
    text = m[2].trim();
  }
  const first = fold(text.split(' ')[0] ?? '');
  if (first in NUMBER_WORDS && text.includes(' ')) {
    qty ||= NUMBER_WORDS[first];
    text = text.slice(text.indexOf(' ') + 1).trim();
  }

  // Refino: "+2" colado no fim do nome ou no começo.
  m = /^(.+?)\s*\+\s*(\d)$/.exec(text);
  if (m) {
    refine = Number(m[2]);
    text = m[1].trim();
  } else if ((m = /^\+\s*(\d)\s+(.+)$/.exec(text))) {
    refine = Number(m[1]);
    text = m[2].trim();
  }

  text = text.replace(/\.$/, '').trim();
  return { name: text, qty: qty || 1, refine, tier, formula, price: null, alt };
}

const priceFrom = (details: string[]): number | null => {
  for (const d of details) {
    const m = /^(?:valor|preco|custo)\s*:\s*([\d.]+)/i.exec(fold(d));
    if (m) {
      const n = Number(m[1].replace(/\./g, ''));
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
};

const detailFormula = (details: string[]): string | null => {
  for (const d of details) {
    const m = /^(?:dano|defesa)\s*:\s*(.+)$/i.exec(d.trim());
    if (m && FORMULA.test(fold(m[1]).trim())) return m[1].trim();
  }
  return null;
};

/**
 * Quebra o texto (mochila ou espaço) em entradas. Separadores: quebra de linha
 * e ";". Linhas rotuladas ("Valor:", "Descrição:", "Efeito:") e descrições
 * longas colam na entrada anterior; cabeçalhos ("Armas:") mudam a seção;
 * rótulos de espaço ("Cabeça: Máscara") fixam o espaço.
 */
export function parseLegacyText(
  text: string | undefined | null,
  options: { slotHint?: ItemSlot } = {}
): ILegacyEntry[] {
  const source = (text ?? '').replace(/\r/g, '');
  type Seg = { text: string; blankBefore: boolean };
  const segs: Seg[] = [];
  let blank = false;
  for (const line of source.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) {
      blank = true;
      continue;
    }
    const labelled =
      DETAIL_LABEL.test(fold(trimmed.replace(BULLET, ''))) ||
      /^gil\s*:/i.test(trimmed);
    const parts = labelled ? [trimmed] : trimmed.split(';');
    for (const part of parts) {
      const p = part.trim();
      if (!p) continue;
      segs.push({ text: p, blankBefore: blank });
      blank = false;
    }
  }

  const entries: ILegacyEntry[] = [];
  let section: SectionKind | null = null;
  let headerLine: string | null = null;
  let current: ILegacyEntry | null = null;
  const fragments = (value: string) =>
    value
      .split(/[;\n]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const attach = (entry: ILegacyEntry, line: string) => {
    entry.details.push(line);
    entry.lines.push(...fragments(line));
  };

  const open = (
    head: string,
    slotHint: ILegacyEntry['slotHint'],
    slotLabel?: string
  ) => {
    const info = readHead(head);
    const entry: ILegacyEntry = {
      raw: head,
      lines: [head],
      details: [],
      section,
      headerLine,
      slotHint,
      slotLabel,
      kind: 'item',
      ...info,
    };
    entries.push(entry);
    current = entry;
    return entry;
  };

  for (let i = 0; i < segs.length; i += 1) {
    const { text: line, blankBefore } = segs[i];
    const bare = line.replace(BULLET, '').trim();
    const f = fold(bare);

    if (RULE_LINE.test(bare)) {
      current = null;
      continue;
    }
    if (/^gil\s*:\s*[\d.]+/.test(f)) {
      entries.push({
        raw: bare,
        lines: [line],
        details: [],
        section,
        headerLine,
        slotHint: null,
        kind: 'gil',
        name: bare,
        qty: 1,
        refine: 0,
        tier: null,
        formula: null,
        price: null,
        alt: [],
      });
      current = null;
      continue;
    }
    if (
      DETAIL_LABEL.test(f) ||
      DETAIL_STANDALONE.test(f) ||
      (current && PROPERTY_WORD.test(f))
    ) {
      if (current) attach(current, line);
      continue;
    }

    const header = /^(.{2,30}):$/.exec(bare);
    if (header) {
      const hf = fold(header[1]).trim();
      const kind = HEADERS.find(([re]) => re.test(hf))?.[1];
      if (kind) {
        section = kind;
        headerLine = line;
        current = null;
        continue;
      }
      // "Nome:" seguido de linhas rotuladas é o bloco de descrição de um item.
      const next = segs[i + 1]?.text ?? '';
      if (DETAIL_LABEL.test(fold(next))) {
        const key = keyOf(header[1]);
        const earlier = entries.find(
          (e) => e.kind === 'item' && keyOf(e.name) === key
        );
        if (earlier) {
          current = earlier;
          earlier.lines.push(line);
          continue;
        }
      }
    }

    // Rótulo de espaço com conteúdo: "Cabeça: Máscara do Mistério".
    const labelled = /^([^:]{3,20}):\s+(\S.*)$/.exec(bare);
    if (labelled) {
      const slot = slotFromLabel(labelled[1]);
      if (slot) {
        const entry = open(labelled[2], slot, labelled[1].trim());
        entry.raw = bare;
        entry.lines = [line];
        continue;
      }
    }

    // Descrição solta logo abaixo de um nome curto.
    if (
      current &&
      !blankBefore &&
      current.kind === 'item' &&
      looksLikeDescription(bare) &&
      isShortName(current.raw.replace(BULLET, ''))
    ) {
      attach(current, line);
      continue;
    }

    // "Long Bow (D10+Dex) c/ 20 Flechas normais": duas entradas numa linha.
    const compound = /^(.+?)\s+c\/\s+(.+)$/i.exec(bare);
    if (compound) {
      const head = open(compound[1], null);
      head.raw = compound[1];
      head.lines = [line];
      const tail = open(compound[2], null);
      tail.raw = compound[2];
      tail.lines = [line];
      continue;
    }

    open(bare, null).lines = [line];
  }

  for (const entry of entries) {
    if (entry.kind !== 'item') continue;
    entry.price = priceFrom(entry.details);
    entry.formula ??= detailFormula(entry.details);
  }
  // O espaço dado vale para a primeira entrada de item, que é o texto dele.
  if (options.slotHint) {
    const first = entries.find((e) => e.kind === 'item');
    if (first && !first.slotHint) first.slotHint = options.slotHint;
  }
  return entries;
}

// ─── Fórmulas ──────────────────────────────────────────────────────────────

const ABILITY: Record<string, string> = {
  for: 'str',
  des: 'dex',
  car: 'cha',
  sab: 'wis',
};

const normFormula = (text: string): string =>
  fold(text)
    .replace(/^ca\s*/, '')
    .replace(/modificador|mod\.?/g, '')
    .replace(/\s+/g, '')
    .replace(/\b1d(\d+)/g, 'd$1')
    .replace(/(^|[+-])1d/g, '$1d')
    .replace(/(for|des|car|sab)/g, (a) => ABILITY[a] ?? a);

/** O bônus fixo que a fórmula soma depois da base ("12 + 1" → 1; "d8 + dex + 1" → 1). */
function declaredBonus(text: string): number | null {
  const f = normFormula(text);
  if (f.includes('*')) return null;
  const terms = f.split(/(?=[+-])/).map((t) => t.replace(/^\+/, ''));
  const numeric = terms.filter((t) => /^-?\d+$/.test(t));
  const base = terms[0];
  if (/^\d+$/.test(base) && terms.length > 1) {
    return numeric.slice(1).reduce((a, b) => a + Number(b), 0);
  }
  if (terms.length === 1 && /^\d+$/.test(base) && /^ca\s*\+/.test(fold(text))) {
    return Number(base);
  }
  return terms
    .filter((t) => t !== base || !/^\d+$/.test(base))
    .filter((t) => /^-?\d+$/.test(t))
    .reduce((a, b) => a + Number(b), 0);
}

const catalogFormula = (item: IItemView): string | null =>
  item.weapon?.damage.raw ?? item.armor?.raw ?? null;

const catalogBonus = (item: IItemView): number =>
  item.weapon?.damage.bonus ?? item.armor?.bonus ?? 0;

// ─── Casamento com o catálogo ──────────────────────────────────────────────

const lev = (a: string, b: string): number => {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = row[j];
      row[j] =
        a[i - 1] === b[j - 1] ? prev : 1 + Math.min(prev, row[j], row[j - 1]);
      prev = tmp;
    }
  }
  return row[b.length];
};

const tokenSimilarity = (a: string, b: string) =>
  a === b ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length);

/** Palavras de categoria que desempatam nomes repetidos (Valiant, Bismarck). */
const CATEGORY_WORDS: [string, string][] = [
  ['pistola', 'pistolas'],
  ['rifle', 'rifles'],
  ['fuzil', 'fuzil'],
  ['espingarda', 'armas-de-fogo'],
];

interface ICandidate {
  item: IItemView;
  score: number;
  how: string;
  customName?: string;
}

const MIN_DOUBT = 0.7;
const MIN_HIGH = 0.9;

export interface ILegacyCatalog {
  items: readonly IItemView[];
}

function scoreName(
  name: string,
  items: readonly IItemView[]
): { item: IItemView; score: number; how: string; template?: boolean }[] {
  const tokens = nameTokens(name);
  if (tokens.length === 0) return [];
  const key = tokens.join(' ');
  const flat = tokens.join('');
  const out: {
    item: IItemView;
    score: number;
    how: string;
    template?: boolean;
  }[] = [];
  const sameSet = (a: string[], b: string[]) =>
    a.length === b.length &&
    [...a].sort().join(' ') === [...b].sort().join(' ');
  const translated = tokens.map((t) => PT_EN[t] ?? t);
  const aliasName = ALIASES[key];

  for (const item of items) {
    if (item.kind === 'service') continue;
    const itemKey = keyOf(item.name.replace(/\[x\]/i, '').trim());
    const itemTokens = itemKey.split(' ').filter(Boolean);
    if (/\[x\]/i.test(item.name)) {
      // "Old [x]": o instrumento qualquer ("Old Lyra") cai no mesmo item.
      if (
        tokens.length === itemTokens.length + 1 &&
        itemTokens.every((t, i) => tokens[i] === t)
      ) {
        out.push({
          item,
          score: 0.85,
          how: 'modelo "[x]" do catálogo',
          template: true,
        });
      }
      continue;
    }
    if (keyOf(item.name) === key) {
      const literal = fold(item.name).replace(/\s+/g, ' ').trim();
      const exact =
        fold(name).replace(/\s+/g, ' ').replace(/[.:]$/, '').trim() === literal;
      out.push({
        item,
        score: exact ? 1 : 0.95,
        how: exact ? 'nome exato' : 'nome sem acento/caixa, singular ou plural',
      });
      continue;
    }
    if (squash(item.name) === flat) {
      out.push({ item, score: 0.95, how: 'nome sem espaço' });
      continue;
    }
    if (aliasName && fold(aliasName) === fold(item.name)) {
      out.push({ item, score: 0.9, how: 'apelido conhecido' });
      continue;
    }
    if (
      sameSet(translated, itemTokens) &&
      translated.some((t, i) => t !== tokens[i])
    ) {
      out.push({ item, score: 0.85, how: 'tradução de termos para o inglês' });
      continue;
    }
    // Aproximação: Dice sobre termos, com termo parecido valendo menos.
    const pool = [...itemTokens];
    let overlap = 0;
    let loose = false;
    for (const t of translated) {
      let best = -1;
      let bestSim = 0;
      pool.forEach((p, idx) => {
        const sim = tokenSimilarity(t, p);
        if (sim > bestSim) {
          bestSim = sim;
          best = idx;
        }
      });
      if (best >= 0 && bestSim >= 0.8) {
        overlap += bestSim === 1 ? 1 : 0.85;
        if (bestSim < 1) loose = true;
        pool.splice(best, 1);
      }
    }
    const dice = (2 * overlap) / (translated.length + itemTokens.length);
    if (dice > 0) {
      out.push({
        item,
        score: Math.round(dice * 0.9 * 100) / 100,
        how: loose
          ? 'aproximação (termos parecidos)'
          : 'aproximação (termos em comum)',
      });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/** O melhor casamento de uma entrada, ou nenhum se não passar do corte. */
export function matchEntry(
  entry: Pick<
    ILegacyEntry,
    'name' | 'alt' | 'tier' | 'formula' | 'price' | 'raw'
  >,
  items: readonly IItemView[]
): {
  chosen: ICandidate | null;
  candidates: { name: string; confidence: number }[];
  notes: string[];
} {
  const notes: string[] = [];
  const names: { text: string; custom?: string }[] = [{ text: entry.name }];
  // "Pistola de Aprendiz [Valiant]": o nome do catálogo vem entre colchetes e
  // o de fora é o nome próprio da peça.
  for (const a of entry.alt) names.push({ text: a, custom: entry.name });

  const hintsText = fold(`${entry.raw} ${entry.alt.join(' ')}`);
  const formula = entry.formula ? normFormula(entry.formula) : null;

  const pool: ICandidate[] = [];
  for (const { text, custom } of names) {
    for (const s of scoreName(text, items).slice(0, 12)) {
      pool.push({
        item: s.item,
        score: custom ? Math.min(s.score, 0.9) : s.score,
        how: custom ? `${s.how}, entre colchetes` : s.how,
        customName: s.template ? text : custom,
      });
    }
  }
  if (pool.length === 0) return { chosen: null, candidates: [], notes };

  pool.sort((a, b) => b.score - a.score);
  if (pool[0].score < MIN_DOUBT) {
    // Nada passa do corte: só palpites, sem desempate.
    const guesses = new Map<string, number>();
    for (const c of pool) {
      if (c.score >= 0.5 && !guesses.has(c.item.name)) {
        guesses.set(c.item.name, c.score);
      }
    }
    return {
      chosen: null,
      candidates: [...guesses].slice(0, 3).map(([name, confidence]) => ({
        name,
        confidence,
      })),
      notes,
    };
  }
  const top = pool[0].score;
  const tied = pool.filter((c) => top - c.score < 0.03);

  const hint = (c: ICandidate): number => {
    let h = 0;
    if (entry.tier && c.item.tier === entry.tier) h += 1;
    if (
      formula &&
      catalogFormula(c.item) &&
      normFormula(catalogFormula(c.item)!) === formula
    )
      h += 2;
    for (const [word, cat] of CATEGORY_WORDS) {
      if (hintsText.includes(word) && c.item.categoryKey.includes(cat)) h += 2;
    }
    if (entry.price !== null && c.item.price === entry.price) h += 1;
    return h;
  };

  let chosen = tied[0];
  if (tied.length > 1) {
    const ranked = [...tied].sort((a, b) => hint(b) - hint(a));
    const sameName = tied.every(
      (c) => keyOf(c.item.name) === keyOf(tied[0].item.name)
    );
    if (hint(ranked[0]) > hint(ranked[1])) {
      chosen = ranked[0];
      notes.push(
        `nome repetido no catálogo (${tied.length}); desempate por tier/fórmula/categoria`
      );
    } else if (
      sameName &&
      tied.every((c) => c.item.categoryKey === tied[0].item.categoryKey)
    ) {
      chosen = { ...tied[0], score: Math.min(tied[0].score, 0.85) };
      notes.push(
        'nome duplicado no catálogo (mesma categoria): escolhido o primeiro'
      );
    } else {
      return {
        chosen: null,
        candidates: tied.map((c) => ({
          name: `${c.item.name} (${c.item.categoryName})`,
          confidence: Math.min(c.score, 0.65),
        })),
        notes: [`ambíguo: ${tied.length} itens do catálogo com esse nome`],
      };
    }
  }

  if (entry.tier && chosen.item.tier && chosen.item.tier !== entry.tier) {
    chosen = { ...chosen, score: Math.round((chosen.score - 0.1) * 100) / 100 };
    notes.push(
      `tier do texto (${entry.tier}) difere do catálogo (${chosen.item.tier})`
    );
  }

  const candidates = pool
    .filter((c) => c.score < MIN_DOUBT && c.score >= 0.5)
    .slice(0, 3)
    .map((c) => ({ name: c.item.name, confidence: c.score }));
  if (chosen.score < MIN_DOUBT) {
    // Abaixo do corte: vira só palpite.
    return {
      chosen: null,
      candidates: [
        { name: chosen.item.name, confidence: chosen.score },
        ...candidates.filter((c) => c.name !== chosen.item.name),
      ].slice(0, 3),
      notes,
    };
  }
  return { chosen, candidates: [], notes };
}

// ─── Proposta por entrada ──────────────────────────────────────────────────

const bandOf = (confidence: number): LegacyBand =>
  confidence >= MIN_HIGH ? 'high' : confidence >= MIN_DOUBT ? 'doubt' : 'none';

const isEquippable = (item: IItemView) => item.slots.length > 0;

/** Converte uma entrada em proposta (espaço, inventário ou Anotações). */
export function proposeEntry(
  entry: ILegacyEntry,
  items: readonly IItemView[],
  source: ILegacyProposal['source']
): ILegacyProposal {
  const base = {
    raw: entry.raw,
    lines: entry.lines,
    source,
    qty: entry.qty,
    refine: 0,
    warnings: [] as string[],
    candidates: [] as ILegacyProposal['candidates'],
  };
  const keepInNotes = (reason: string, extra: Partial<ILegacyProposal> = {}) =>
    ({
      ...base,
      match: null,
      itemName: null,
      confidence: 0,
      band: 'none' as const,
      target: 'notes' as const,
      reason,
      ...extra,
    }) satisfies ILegacyProposal;

  if (entry.kind === 'gil') {
    return keepInNotes('moeda: a ficha tem o campo Gil próprio');
  }
  if (entry.slotHint === 'unknown-slot') {
    base.warnings.push(`"${entry.slotLabel}": a ficha só tem dois acessórios`);
  }

  const result = matchEntry(entry, items);
  if (!result.chosen) {
    return keepInNotes(result.notes[0] ?? 'sem item parecido no catálogo', {
      candidates: result.candidates,
      warnings: [...base.warnings, ...result.notes.slice(1)],
    });
  }

  const { item, score, how, customName } = result.chosen;
  const warnings = [...base.warnings, ...result.notes];
  let refine = 0;
  let qty = entry.qty;

  if (isEquippable(item)) {
    qty = 1;
    const cat = catalogBonus(item);
    const declared = entry.formula ? declaredBonus(entry.formula) : null;
    if (entry.refine > 0) {
      if (declared !== null) {
        refine = Math.max(0, declared - cat);
        if (refine === 0) {
          warnings.push(
            `+${entry.refine} do nome é o bônus do tier (a fórmula bate com o catálogo)`
          );
        }
      } else if (entry.refine === cat) {
        warnings.push(
          `+${entry.refine} do nome parece ser o bônus do tier, não refino`
        );
      } else {
        refine = entry.refine;
        warnings.push(
          `+${entry.refine} lido como refino, sem fórmula para conferir`
        );
      }
    } else if (declared !== null && declared > cat) {
      refine = declared - cat;
      warnings.push(
        `fórmula do texto soma +${declared} e o catálogo +${cat}: lido como refino +${refine}`
      );
    }
    const catFormula = catalogFormula(item);
    if (
      entry.formula &&
      catFormula &&
      normFormula(entry.formula) !== normFormula(catFormula)
    ) {
      warnings.push(
        `fórmula do texto (${entry.formula}) difere do catálogo (${catFormula})`
      );
    }
  } else if (entry.refine > 0) {
    warnings.push(
      `+${entry.refine} ignorado: ${item.name} não se equipa, então não tem refino`
    );
  }

  if (entry.qty > 1 && isEquippable(item)) {
    warnings.push(
      `quantidade ${entry.qty} ignorada: peça equipável conta como 1`
    );
  }

  let custom = customName;
  if (custom && custom.length > 40) {
    warnings.push('nome próprio passa de 40 caracteres: não foi guardado');
    custom = undefined;
  }

  const confidence = score;
  const reasonParts = [how];

  if (entry.slotHint && entry.slotHint !== 'unknown-slot') {
    if (isEquippable(item) && fitsSlot(item, entry.slotHint)) {
      return {
        ...base,
        match: item._id,
        itemName: item.name,
        confidence,
        band: bandOf(confidence),
        qty,
        refine,
        ...(custom ? { customName: custom } : {}),
        target: entry.slotHint,
        slotBasis: source === 'backpack' ? 'label' : 'slot-field',
        reason: reasonParts.join('; '),
        warnings,
        candidates: [],
      };
    }
    warnings.push(
      `${item.name} não cabe no espaço indicado (${entry.slotLabel ?? entry.slotHint}): vai para o inventário`
    );
  }

  return {
    ...base,
    match: item._id,
    itemName: item.name,
    confidence,
    band: bandOf(confidence),
    qty,
    refine,
    ...(custom ? { customName: custom } : {}),
    target: item.kind === 'service' ? 'notes' : 'inventory',
    reason: reasonParts.join('; '),
    warnings,
    candidates: [],
  };
}

// ─── A ficha inteira ───────────────────────────────────────────────────────

export interface ILegacyPlan {
  proposals: ILegacyProposal[];
  /** O texto que sobra nas Anotações se só as linhas propostas (>= corte) saírem. */
  backpackAfter: string;
}

/**
 * Lê espaços em texto e mochila de uma ficha e propõe o destino de cada
 * entrada. `items` é o catálogo inteiro. Espaço já ocupado por item do
 * catálogo não é tocado. Quando o texto não diz o espaço, a primeira arma, a
 * primeira armadura e o primeiro escudo (nessa ordem de leitura) ocupam os
 * espaços livres com `slotBasis: 'inferred'`, que a staff confirma.
 */
export function planLegacySheet(
  equipment: Equipment & { backpack?: unknown },
  items: readonly IItemView[],
  options: { minConfidence?: number } = {}
): ILegacyPlan {
  const min = options.minConfidence ?? MIN_DOUBT;
  const proposals: ILegacyProposal[] = [];
  const taken = new Set<ItemSlot>();

  for (const slot of SLOT_KEYS) {
    const read = readSlot(equipment[slot]);
    if (read.kind === 'copy') taken.add(slot);
  }

  for (const slot of SLOT_KEYS) {
    const read = readSlot(equipment[slot]);
    if (read.kind !== 'legacy') continue;
    const text = read.description
      ? `${read.name}\n${read.description}`
      : read.name;
    const entries = parseLegacyText(text, { slotHint: slot });
    for (const entry of entries) {
      // O espaço sabe o seu lugar mesmo quando o texto não traz rótulo.
      proposals.push(proposeEntry(entry, items, slot));
    }
  }

  const backpack =
    typeof equipment.backpack === 'string' ? equipment.backpack : '';
  const entries = parseLegacyText(backpack);
  const byProposal = new Map<ILegacyProposal, ILegacyEntry>();
  for (const entry of entries) {
    const p = proposeEntry(entry, items, 'backpack');
    p.headerLine = entry.headerLine;
    proposals.push(p);
    byProposal.set(p, entry);
  }

  // Um espaço, uma peça: a segunda que pede o mesmo espaço vai ao inventário.
  const claim = (p: ILegacyProposal) => {
    if (p.target === 'inventory' || p.target === 'notes') return;
    if (taken.has(p.target)) {
      p.warnings.push(`espaço ${p.target} já ocupado: vai para o inventário`);
      p.target = 'inventory';
      delete p.slotBasis;
      return;
    }
    taken.add(p.target);
  };
  proposals.forEach(claim);

  // Inferência: só para entradas sem rótulo, em seção de armas/armadura ou sem
  // seção, com confiança alta.
  const inferable = (p: ILegacyProposal) => {
    const entry = byProposal.get(p);
    if (!entry || p.target !== 'inventory' || p.band !== 'high') return null;
    if (entry.slotHint) return null;
    if (
      entry.section &&
      entry.section !== 'weapons' &&
      entry.section !== 'armor'
    ) {
      return null;
    }
    return items.find((i) => i._id === p.match) ?? null;
  };
  const infer = (
    pick: (item: IItemView) => boolean,
    slot: ItemSlot,
    allowed: (item: IItemView) => boolean = () => true
  ) => {
    if (taken.has(slot)) return;
    for (const p of proposals) {
      const item = inferable(p);
      if (!item || !pick(item) || !allowed(item)) continue;
      if (!fitsSlot(item, slot)) continue;
      p.target = slot;
      p.slotBasis = 'inferred';
      p.reason += `; espaço inferido pelo tipo (${item.kind})`;
      taken.add(slot);
      return;
    }
  };
  infer((i) => i.kind === 'weapon', 'hand');
  infer((i) => i.kind === 'armor', 'torso');
  const holder = proposals.find((p) => p.target === 'hand' && p.match);
  const holderItem = holder && items.find((i) => i._id === holder.match);
  infer(
    (i) => i.kind === 'shield',
    'offhand',
    () => !holderItem?.twoHanded
  );

  const goes = new Set(
    proposals.filter(
      (p) =>
        p.target !== 'notes' && p.confidence >= min && p.source === 'backpack'
    )
  );
  return {
    proposals,
    backpackAfter: backpackLeftover(backpack, proposals, goes),
  };
}

/**
 * O texto da mochila sem as linhas das propostas em `goes`. Uma linha só sai
 * quando todas as entradas que a usam saíram: "Uso Único" aparece em várias, e
 * "Long Bow ... c/ 20 Flechas" em duas. Um cabeçalho ("Armas:") sai junto
 * quando todas as suas entradas saíram.
 */
export function backpackLeftover(
  backpack: string,
  proposals: readonly ILegacyProposal[],
  goes: ReadonlySet<ILegacyProposal>
): string {
  const owners = new Map<string, boolean>();
  for (const p of proposals) {
    if (p.source !== 'backpack') continue;
    for (const line of p.lines) {
      const key = line.trim();
      owners.set(key, (owners.get(key) ?? true) && goes.has(p));
    }
  }
  const drop = [...owners].filter(([, all]) => all).map(([line]) => line);
  const headers = new Map<string, boolean>();
  for (const p of proposals) {
    if (p.source !== 'backpack' || !p.headerLine) continue;
    headers.set(
      p.headerLine,
      (headers.get(p.headerLine) ?? true) && goes.has(p)
    );
  }
  for (const [line, empty] of headers) if (empty) drop.push(line);
  return backpackWithout(backpack, drop);
}
