import type {
  IGrimoireSpell,
  IItemArmorClass,
  ItemEffect,
  ItemEffectScope,
  ItemKind,
} from '../services/itemTopic.service';
import type {
  IItemWarningRecord,
  IItemWeapon,
  ItemSlot,
} from '../db/items/item.d';
import { isImageUrl } from './imageUrl';
import {
  cleanCells,
  cleanColumnDefs,
  columnDefsOf,
  columnKey,
  forbiddenKeysOf,
  type CellValue,
  type IColumnDef,
} from './itemColumns';
import {
  ABILITY_LABELS,
  CONDITION_LABELS,
  ELEMENT_LABELS,
  KINDS,
  MODIFIER_LABELS,
  SCOPES,
  SLOTS,
  TIERS,
  armorText,
  damageText,
  effectText,
} from './itemFormat';

/**
 * O catálogo de itens como o app o enxerga: as visões (o que cada leitor
 * recebe), o agrupamento por loja, os filtros e a validação do que a staff
 * grava. Puro, sem banco nem React: roda no servidor, no cliente e nos testes.
 */

// ─── Visões ────────────────────────────────────────────────────────────────

export interface IItemView {
  _id: string;
  name: string;
  slug: string;
  kind: ItemKind;
  categoryId: string;
  categoryKey: string;
  categoryName: string;
  shop: string;
  tier: string | null;
  tierRaw: number | null;
  enhancementBonus: number | null;
  price: number | null;
  availability: number | null;
  description: string | null;
  icon: string | null;
  slots: ItemSlot[];
  twoHanded: boolean;
  properties: string[];
  weapon: IItemWeapon | null;
  armor: IItemArmorClass | null;
  target: string | null;
  extra: Record<string, CellValue>;
  packSize: number | null;
  effects: ItemEffect[];
  notes: string[];
  contents: IGrimoireSpell[] | null;
  isApp?: boolean;
  // Só a staff recebe: marca de curado, avisos da importação, tópico de origem.
  curatedFields?: string[];
  warnings?: IItemWarningRecord[];
  flags?: string[];
  sourceTopic?: string;
}

export interface ICategoryView {
  _id: string;
  key: string;
  name: string;
  slug: string;
  topic: string;
  kind: ItemKind;
  banner: string | null;
  description: string;
  properties: string[];
  defaultSlots: ItemSlot[];
  twoHanded: boolean;
  // Cabeçalhos legados do fórum; o importador é o dono (categoria do fórum).
  columns: string[];
  // Sempre preenchido: as gravadas, ou as derivadas de `columns`.
  columnDefs: IColumnDef[];
  hasStoredColumnDefs: boolean;
  // Seção da loja escolhida pelo admin (ainda sem uso).
  shop: string | null;
  notes: string[];
  // Versão (ISO) para a edição otimista: `expectedUpdatedAt` no PUT.
  updatedAt: string | null;
  isApp?: boolean;
  curatedFields?: string[];
}

export interface IEffectView {
  key: string;
  scope: ItemEffectScope;
  section: string;
  name: string;
  description: string;
  mechanics: ItemEffect[];
  isApp?: boolean;
  // Quantos itens da loja o usam e quais (slug + nome), para o "Em: …".
  usedBy: { slug: string; name: string }[];
  curatedFields?: string[];
}

export interface ICatalog {
  items: IItemView[];
  categories: ICategoryView[];
  effects: IEffectView[];
}

type Raw = Record<string, unknown>;

const id = (value: unknown) => String(value ?? '');

/**
 * A leitura pública não carrega o que é da staff: curadoria, avisos e marcas
 * da importação só dizem algo a quem edita.
 */
export function toItemView(doc: Raw, staff: boolean): IItemView {
  const source = (doc.source ?? {}) as { source?: string; topic?: string };
  const view: IItemView = {
    _id: id(doc._id),
    name: doc.name as string,
    slug: doc.slug as string,
    kind: doc.kind as ItemKind,
    categoryId: id(doc.categoryId),
    categoryKey: doc.categoryKey as string,
    categoryName: doc.categoryName as string,
    shop: doc.shop as string,
    tier: (doc.tier as string | null) ?? null,
    tierRaw: (doc.tierRaw as number | null) ?? null,
    enhancementBonus: (doc.enhancementBonus as number | null) ?? null,
    price: (doc.price as number | null) ?? null,
    availability: (doc.availability as number | null) ?? null,
    description: (doc.description as string | null) ?? null,
    icon: (doc.icon as string | null) ?? null,
    slots: (doc.slots as ItemSlot[]) ?? [],
    twoHanded: !!doc.twoHanded,
    properties: (doc.properties as string[]) ?? [],
    weapon: (doc.weapon as IItemWeapon | null) ?? null,
    armor: (doc.armor as IItemArmorClass | null) ?? null,
    target: (doc.target as string | null) ?? null,
    extra: (doc.extra as Record<string, CellValue>) ?? {},
    packSize: (doc.packSize as number | null) ?? null,
    effects: (doc.effects as ItemEffect[]) ?? [],
    notes: (doc.notes as string[]) ?? [],
    contents: (doc.contents as IGrimoireSpell[] | null) ?? null,
  };
  if (staff) {
    view.isApp = source.source === 'app';
    view.curatedFields = (doc.curatedFields as string[]) ?? [];
    view.warnings = (doc.warnings as IItemWarningRecord[]) ?? [];
    view.flags = (doc.flags as string[]) ?? [];
    view.sourceTopic = source.topic;
  }
  return view;
}

/** `columnDefs` gravado e válido (senão a categoria usa as derivadas). */
export const hasStoredColumnDefs = (doc: Raw): boolean =>
  Array.isArray(doc.columnDefs) &&
  doc.columnDefs.length > 0 &&
  cleanColumnDefs(doc.columnDefs).ok;

export function toCategoryView(doc: Raw, staff: boolean): ICategoryView {
  const source = (doc.source ?? {}) as { source?: string };
  const view: ICategoryView = {
    _id: id(doc._id),
    key: doc.key as string,
    name: doc.name as string,
    slug: doc.slug as string,
    topic: doc.topic as string,
    kind: doc.kind as ItemKind,
    banner: (doc.banner as string | null) ?? null,
    description: (doc.description as string) ?? '',
    properties: (doc.properties as string[]) ?? [],
    defaultSlots: (doc.defaultSlots as ItemSlot[]) ?? [],
    twoHanded: !!doc.twoHanded,
    columns: (doc.columns as string[]) ?? [],
    columnDefs: columnDefsOf(doc),
    hasStoredColumnDefs: hasStoredColumnDefs(doc),
    shop: (doc.shop as string | null | undefined) ?? null,
    notes: (doc.notes as string[]) ?? [],
    updatedAt: doc.updatedAt
      ? new Date(doc.updatedAt as Date).toISOString()
      : null,
  };
  if (staff) {
    view.isApp = source.source === 'app';
    view.curatedFields = (doc.curatedFields as string[]) ?? [];
  }
  return view;
}

export function toEffectView(
  doc: Raw,
  usedBy: IEffectView['usedBy'],
  staff: boolean
): IEffectView {
  const source = (doc.source ?? {}) as { source?: string };
  const view: IEffectView = {
    key: doc.key as string,
    scope: doc.scope as ItemEffectScope,
    section: doc.section as string,
    name: doc.name as string,
    description: (doc.description as string) ?? '',
    mechanics: (doc.mechanics as ItemEffect[]) ?? [],
    usedBy,
  };
  if (staff) {
    view.isApp = source.source === 'app';
    view.curatedFields = (doc.curatedFields as string[]) ?? [];
  }
  return view;
}

// ─── Lojas e exibição ──────────────────────────────────────────────────────

export interface IShop {
  id: string;
  name: string;
  label: string;
}

export const SHOPS: readonly IShop[] = [
  { id: 't17', name: 'Armas', label: 'Loja de Armas' },
  { id: 't18', name: 'Armaduras', label: 'Loja de Armaduras' },
  { id: 't20', name: 'Itens', label: 'Loja de Itens' },
  { id: 't24', name: 'Diversas', label: 'Lojas Diversas' },
  { id: 't53', name: 'Livraria', label: 'Livraria' },
  { id: 'app', name: 'Do app', label: 'Itens do app' },
];

export const shopOf = (topic: string): IShop =>
  SHOPS.find((s) => s.id === topic) ?? SHOPS[SHOPS.length - 1];

export type CategoryDisplay = 'table' | 'cards' | 'books';

/** Armas e armaduras leem melhor em tabela; o resto, em cartões. */
export function displayOf(kind: ItemKind): CategoryDisplay {
  if (kind === 'weapon' || kind === 'armor' || kind === 'shield') {
    return 'table';
  }
  return kind === 'grimoire' ? 'books' : 'cards';
}

/** O número principal do item: dano das armas, CA das armaduras. */
export function statOf(
  item: Pick<IItemView, 'weapon' | 'armor' | 'kind'>
): { label: string; value: string } | null {
  if (item.weapon) {
    return { label: 'Dano', value: damageText(item.weapon.damage) };
  }
  if (item.armor) return { label: 'CA', value: armorText(item.armor) };
  return null;
}

export { columnKey };

export interface IExtraColumn {
  key: string;
  label: string;
}

// Cabeçalhos que o app já entende (tier, custo, dano...): não viram campo
// extra do item. Qualquer outro é uma coluna extra da categoria.
const FIXED_COLUMN_KEYS = new Set([
  'tipo',
  'tier',
  'custo',
  'dispon',
  'dano',
  'ca',
  'habilidade',
  'habilidades',
  'efeito',
  'alvo',
  'notas',
  'descricao',
  'preco',
  'precoGil',
  'qualidadeDoQuarto',
  'kit',
  'conteudo',
  'item',
  'feitico',
  'custoDeMana',
  'formatoTabela',
]);

/**
 * As colunas extras da categoria: as do cabeçalho do fórum que viram campo do
 * item (`extra.<chave>`) e coluna da tabela (Alcance extra, Tiros...).
 */
export function extraColumnsOf(
  category: Pick<ICategoryView, 'columns'>
): IExtraColumn[] {
  return category.columns
    .map((label) => ({ key: columnKey(label), label }))
    .filter((column) => column.key && !FIXED_COLUMN_KEYS.has(column.key));
}

/** Cabeçalhos fixos: o resto de `columns` são as extras. */
export function fixedColumnsOf(
  category: Pick<ICategoryView, 'columns'>
): string[] {
  const extra = new Set(extraColumnsOf(category).map((e) => e.label));
  return category.columns.filter((c) => !extra.has(c));
}

export interface ICustomColumn {
  key: string;
  label: string;
  def: IColumnDef;
}

/**
 * As colunas sem papel (os dados vivem em `item.extra[id]`), pelas `columnDefs`
 * da categoria. Colunas com papel usam os campos tipados do item.
 */
export function customColumnsOf(
  category: Pick<ICategoryView, 'columnDefs'>
): ICustomColumn[] {
  return category.columnDefs
    .filter((def) => def.role === null)
    .map((def) => ({ key: def.id, label: def.label, def }));
}

/** Own-key read of `extra`: an inherited name never reads as a value. */
export function ownExtra(
  extra: Record<string, unknown> | null | undefined,
  key: string
): unknown {
  return extra && Object.hasOwn(extra, key) ? extra[key] : undefined;
}

/** O valor de uma célula para exibir; `null` só para vazio (0 e não valem). */
export function formatCell(
  def: Pick<IColumnDef, 'type' | 'unit'> | undefined,
  value: unknown
): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'boolean' || def?.type === 'bool') {
    const yes = value === true || value === 'true';
    return yes ? 'Sim' : 'Não';
  }
  if (typeof value === 'number') {
    const text = value.toLocaleString('pt-BR');
    return def?.type === 'number' && def.unit ? `${text} ${def.unit}` : text;
  }
  return String(value);
}

// ─── Filtros do catálogo ───────────────────────────────────────────────────

export interface IItemFilters {
  shop: string | null;
  category: string | null;
  tiers: string[];
  priceMin: number | null;
  priceMax: number | null;
  hasEffect: boolean;
  query: string;
}

export const EMPTY_FILTERS: IItemFilters = {
  shop: null,
  category: null,
  tiers: [],
  priceMin: null,
  priceMax: null,
  hasEffect: false,
  query: '',
};

const fold = (text: string) =>
  text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Há linha na lista de efeitos (qualquer tipo): decide a coluna da tabela. */
export const hasEffect = (item: Pick<IItemView, 'effects'>) =>
  item.effects.length > 0;

/**
 * O filtro "Tem efeito" conta só efeitos tipados e nomeados (dano, condição,
 * cura, modificador, elemento, ref). Texto livre, dano base e CA não contam.
 */
export const hasTypedEffect = (item: Pick<IItemView, 'effects'>) =>
  item.effects.some((e) => e.type !== 'custom');

export function matchesFilters(
  item: IItemView,
  filters: IItemFilters,
  categoryById: Map<string, ICategoryView>
): boolean {
  const category = categoryById.get(item.categoryId);
  if (filters.shop && (category?.topic ?? item.shop) !== filters.shop) {
    return false;
  }
  if (filters.category && item.categoryId !== filters.category) return false;
  if (
    filters.tiers.length &&
    !(item.tier && filters.tiers.includes(item.tier))
  ) {
    return false;
  }
  if (filters.priceMin !== null && (item.price ?? -1) < filters.priceMin) {
    return false;
  }
  if (
    filters.priceMax !== null &&
    (item.price === null || item.price > filters.priceMax)
  ) {
    return false;
  }
  if (filters.hasEffect && !hasTypedEffect(item)) return false;
  const query = fold(filters.query.trim());
  if (query) {
    const stat = statOf(item);
    const haystack = fold(
      [
        item.name,
        category?.name ?? item.categoryName,
        item.effects.map(effectText).join(' '),
        stat?.value ?? '',
        Object.values(item.extra).join(' '),
        item.description ?? '',
      ].join(' ')
    );
    if (!haystack.includes(query)) return false;
  }
  return true;
}

/** Chips dos filtros ativos (o `shop` só entra sem categoria escolhida). */
export function activeFilterChips(
  filters: IItemFilters,
  categoryById: Map<string, ICategoryView>
): { key: keyof IItemFilters; label: string }[] {
  const chips: { key: keyof IItemFilters; label: string }[] = [];
  if (filters.category) {
    chips.push({
      key: 'category',
      label: categoryById.get(filters.category)?.name ?? 'Categoria',
    });
  } else if (filters.shop) {
    chips.push({ key: 'shop', label: shopOf(filters.shop).name });
  }
  if (filters.tiers.length) {
    const sorted = [...filters.tiers].sort(
      (a, b) => TIERS.indexOf(a as never) - TIERS.indexOf(b as never)
    );
    chips.push({ key: 'tiers', label: `Tier ${sorted.join(', ')}` });
  }
  if (filters.priceMin !== null || filters.priceMax !== null) {
    const min = (filters.priceMin ?? 0).toLocaleString('pt-BR');
    const max =
      filters.priceMax === null
        ? '∞'
        : filters.priceMax.toLocaleString('pt-BR');
    chips.push({ key: 'priceMin', label: `${min} – ${max} Gil` });
  }
  if (filters.hasEffect) chips.push({ key: 'hasEffect', label: 'Tem efeito' });
  if (filters.query.trim()) {
    chips.push({ key: 'query', label: `“${filters.query.trim()}”` });
  }
  return chips;
}

// ─── Glossário das propriedades (t280) ─────────────────────────────────────

export const GLOSSARY: Record<string, string> = {
  acuidade:
    'Ao atacar com esta arma, você escolhe usar o modificador de FOR ou de DES na jogada de ataque e de dano. O mesmo modificador vale para as duas jogadas.',
  alcance:
    'A arma adiciona 1 metro ao seu alcance quando você ataca com ela. Também define o alcance dos ataques de oportunidade.',
  arremesso:
    'Você pode arremessar a arma para fazer um ataque à distância, usando o mesmo modificador que usaria no corpo a corpo.',
  distancia:
    'Dois números: a distância normal e a máxima, em metros. Além da normal, o ataque tem desvantagem; além da máxima, não é possível atacar.',
  'duas maos':
    'A arma requer as duas mãos para ser usada. Só importa ao atacar, não enquanto apenas a segura.',
  leve: 'Pequena e fácil de manusear: ideal para combater com duas armas, atacando com a outra mão como ação bônus.',
  municao:
    'Só ataca à distância se houver munição. Cada ataque gasta uma peça; ao fim da batalha, role o dado das gastas para recuperar parte delas.',
  pesada:
    'Criaturas Pequenas têm desvantagem nas jogadas de ataque com esta arma.',
  recarga:
    'Dispara apenas uma peça de munição por ação, ação bônus ou reação, não importa quantos ataques você tenha.',
  especial:
    'Regras próprias, descritas na arma (bumerangues, rifles de precisão, fuzis).',
  versatil:
    'Pode ser usada com uma ou duas mãos; o dano entre parênteses vale para o uso com as duas.',
};

const GLOSSARY_ALIASES: Record<string, string> = {
  pesado: 'pesada',
  recarrega: 'recarga',
};

/** "Distância: 45m a 182m" → { name: "Distância", value: "45m a 182m" }. */
export function splitProperty(text: string): { name: string; value: string } {
  const colon = text.indexOf(':');
  if (colon > 0) {
    return {
      name: text.slice(0, colon).trim(),
      value: text.slice(colon + 1).trim(),
    };
  }
  const paren = text.match(/^(.+?)\s*\((.+)\)$/);
  if (paren) return { name: paren[1].trim(), value: paren[2].trim() };
  const spaced = text.match(/^(Arremesso)\s+(\d.*)$/i);
  if (spaced) return { name: spaced[1], value: spaced[2] };
  return { name: text.trim(), value: '' };
}

export function glossaryFor(property: string): string | null {
  const key = fold(splitProperty(property).name);
  return GLOSSARY[GLOSSARY_ALIASES[key] ?? key] ?? null;
}

export const GLOSSARY_NAMES = [
  'Acuidade',
  'Alcance',
  'Arremesso',
  'Distância',
  'Duas Mãos',
  'Leve',
  'Munição',
  'Pesada',
  'Recarga',
  'Especial',
  'Versátil',
];

// ─── Validação do que a staff grava ────────────────────────────────────────

const DICE = /^(\d*d\d+|\d+)$/i;
const isRecord = (v: unknown): v is Raw =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const optional = (v: unknown) => text(v) || undefined;
// Células genéricas: texto, número finito ou sim/não; o resto some.
const extraValue = (v: unknown): CellValue =>
  typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))
    ? v
    : text(v);

export class ItemInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ItemInputError';
  }
}

const fail = (message: string): never => {
  throw new ItemInputError(message);
};

/** Uma linha de efeito saneada; lança `ItemInputError` com a mensagem da linha. */
export function cleanEffect(raw: unknown, index = 0): ItemEffect {
  const at = `Efeito ${index + 1}`;
  if (!isRecord(raw)) return fail(`${at}: formato inválido.`);
  switch (raw.type) {
    case 'damage': {
      const dice = text(raw.dice);
      if (!DICE.test(dice)) {
        return fail(`${at}: dados no formato 1d6, 2d8 ou um número fixo.`);
      }
      const element = optional(raw.element);
      if (element && !ELEMENT_LABELS[element]) {
        return fail(`${at}: elemento desconhecido.`);
      }
      return {
        type: 'damage',
        dice,
        ...(element ? { element } : {}),
        ...(raw.when === 'crit' ? { when: 'crit' } : {}),
      };
    }
    case 'condition': {
      const condition = text(raw.condition);
      if (!CONDITION_LABELS[condition]) {
        return fail(`${at}: escolha uma condição.`);
      }
      const save = optional(raw.save);
      if (save && !ABILITY_LABELS[save]) {
        return fail(`${at}: atributo do teste desconhecido.`);
      }
      const dc = Number(raw.saveDc);
      if (save && (!Number.isInteger(dc) || dc < 1)) {
        return fail(`${at}: com teste de resistência, a CD é obrigatória.`);
      }
      const duration = optional(raw.duration);
      return {
        type: 'condition',
        condition,
        mode: raw.mode === 'cure' ? 'cure' : 'apply',
        ...(save ? { save, saveDc: dc } : {}),
        ...(duration ? { duration } : {}),
        ...(raw.touch ? { touch: true } : {}),
      };
    }
    case 'heal': {
      const amount = text(raw.amount);
      if (!amount) return fail(`${at}: informe quanto restaura.`);
      const resource = raw.resource === 'spellSlot' ? 'spellSlot' : 'hp';
      const level = Number(raw.slotLevel);
      return {
        type: 'heal',
        amount,
        resource,
        ...(resource === 'spellSlot' && Number.isInteger(level) && level >= 1
          ? { slotLevel: Math.min(level, 9) }
          : {}),
        ...(raw.alternative ? { alternative: true } : {}),
      };
    }
    case 'modifier': {
      const target = text(raw.target);
      if (!MODIFIER_LABELS[target])
        return fail(`${at}: escolha o alvo do bônus.`);
      const value = Number(raw.value);
      if (raw.value === '' || raw.value === null || !Number.isFinite(value)) {
        return fail(`${at}: informe o valor do modificador, ex.: +2.`);
      }
      return {
        type: 'modifier',
        target,
        value,
        ...(raw.unit === 'percent' ? { unit: 'percent' } : {}),
      };
    }
    case 'element': {
      const element = text(raw.element);
      if (!ELEMENT_LABELS[element]) return fail(`${at}: escolha o elemento.`);
      return {
        type: 'element',
        element,
        mode: raw.mode === 'touch' ? 'touch' : 'attack',
      };
    }
    case 'ref': {
      const effectId = text(raw.effectId);
      if (!effectId) return fail(`${at}: escolha um efeito do catálogo.`);
      return {
        type: 'ref',
        effectId,
        scope: text(raw.scope),
        forumKey: text(raw.forumKey) || effectId,
        name: text(raw.name),
      };
    }
    case 'custom': {
      const body = text(raw.text);
      if (!body) return fail(`${at}: escreva o efeito ou remova a linha.`);
      return { type: 'custom', text: body };
    }
    default:
      return fail(`${at}: tipo de efeito desconhecido.`);
  }
}

export function cleanEffects(raw: unknown): ItemEffect[] {
  if (!Array.isArray(raw)) return fail('Efeitos: formato inválido.');
  return raw.map((effect, i) => cleanEffect(effect, i));
}

const int = (v: unknown, label: string, min: number, max?: number) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || (max !== undefined && n > max)) {
    fail(
      max === undefined
        ? `${label}: informe um número inteiro a partir de ${min}.`
        : `${label}: vai de ${min} a ${max}.`
    );
  }
  return n;
};

/** Só link http(s) ou imagem enviada ao app; vazio limpa o campo. */
const imageOrNull = (v: unknown): string | null => {
  const url = optional(v);
  if (!url) return null;
  return isImageUrl(url)
    ? url
    : fail('Imagem inválida: use um link http(s) ou envie o arquivo.');
};

const nullable = <T>(v: unknown, parse: (v: unknown) => T): T | null =>
  v === null || v === undefined || v === '' ? null : parse(v);

const slotList = (v: unknown): ItemSlot[] => {
  if (!Array.isArray(v) || v.some((s) => !SLOTS.includes(s))) {
    return fail('Slots: valor inválido.');
  }
  return [...new Set(v as ItemSlot[])];
};

const stringList = (v: unknown, label: string): string[] => {
  if (!Array.isArray(v) || v.some((s) => typeof s !== 'string')) {
    return fail(`${label}: formato inválido.`);
  }
  return (v as string[]).map((s) => s.trim()).filter(Boolean);
};

/** Campo de item que a staff pode gravar, com o saneamento de cada um. */
const ITEM_FIELDS: Record<string, (v: unknown) => unknown> = {
  name: (v) => text(v) || fail('Dê um nome ao item.'),
  kind: (v) =>
    KINDS.includes(v as ItemKind) ? v : fail('Tipo de item desconhecido.'),
  tier: (v) =>
    nullable(v, (t) =>
      TIERS.includes(t as never) ? t : fail('Tier desconhecido.')
    ),
  price: (v) => nullable(v, (n) => int(n, 'Custo', 0)),
  availability: (v) => nullable(v, (n) => int(n, 'Disponibilidade', 0, 100)),
  description: (v) => optional(v) ?? null,
  icon: (v) => imageOrNull(v),
  slots: slotList,
  twoHanded: (v) => !!v,
  target: (v) => optional(v) ?? null,
  packSize: (v) => nullable(v, (n) => int(n, 'Unidades por compra', 1)),
  notes: (v) => stringList(v, 'Notas'),
  effects: cleanEffects,
  offShop: (v) => !!v,
  extra: (v) => {
    if (!isRecord(v)) return fail('Campos extras: formato inválido.');
    if (forbiddenKeysOf(v).length)
      return fail('Campos extras: chave inválida.');
    return Object.fromEntries(
      Object.entries(v)
        .map(([k, value]) => [k, extraValue(value)] as const)
        .filter(([, value]) => value !== '')
    );
  },
  weapon: (v) => (v === null ? null : isRecord(v) ? v : fail('Arma inválida.')),
  armor: (v) =>
    v === null ? null : isRecord(v) ? v : fail('Armadura inválida.'),
  contents: (v) => {
    if (v === null) return null;
    if (!Array.isArray(v)) return fail('Feitiços: formato inválido.');
    return v.map((spell, i) => {
      if (!isRecord(spell) || !text(spell.name)) {
        return fail(`Feitiço ${i + 1}: formato inválido.`);
      }
      return {
        ...spell,
        circle: nullable(spell.circle, (n) => int(n, 'Círculo', 0, 9)),
      };
    });
  },
};

/** Campos que dão a mesma curadoria que o resto, mas passam por regra própria. */
const ITEM_CATEGORY_FIELDS = ['categoryId'];

/**
 * O corpo de um item saneado: só os campos conhecidos, cada um validado.
 * Em `partial` (PUT) vale só o que veio; na criação, nome e categoria são
 * obrigatórios.
 */
export function cleanItemInput(body: Raw, options: { partial: boolean }): Raw {
  const out: Raw = {};
  for (const [field, clean] of Object.entries(ITEM_FIELDS)) {
    if (field in body) out[field] = clean(body[field]);
  }
  for (const field of ITEM_CATEGORY_FIELDS) {
    if (field in body) {
      const value = text(body[field]);
      if (!value) fail('Escolha a categoria.');
      out[field] = value;
    }
  }
  if (!options.partial) {
    if (!out.name) fail('Dê um nome ao item.');
    if (!out.categoryId) fail('Escolha a categoria.');
    if (!out.kind) fail('Escolha o tipo do item.');
  }
  return out;
}

/** Nome e escopo definem a chave; mecânica e texto são o resto. */
export function cleanEffectInput(
  body: Raw,
  options: { partial: boolean }
): Raw {
  const out: Raw = {};
  if ('name' in body)
    out.name = text(body.name) || fail('Dê um nome ao efeito.');
  if ('scope' in body) {
    out.scope = SCOPES.includes(body.scope as ItemEffectScope)
      ? body.scope
      : fail('Escolha o escopo do efeito.');
  }
  if ('description' in body) {
    out.description =
      text(body.description) || fail('Escreva o texto da regra.');
  }
  if ('mechanics' in body) {
    const list = cleanEffects(body.mechanics);
    if (list.some((e) => e.type === 'ref')) {
      fail('Um efeito não pode usar outro efeito nomeado.');
    }
    out.mechanics = list;
  }
  if (!options.partial) {
    if (!out.name) fail('Dê um nome ao efeito.');
    if (!out.scope) fail('Escolha o escopo do efeito.');
    if (!out.description) fail('Escreva o texto da regra.');
  }
  return out;
}

export function cleanCategoryInput(body: Raw): Raw {
  const out: Raw = {};
  if ('name' in body)
    out.name = text(body.name) || fail('Dê um nome à categoria.');
  if ('description' in body) out.description = text(body.description);
  if ('banner' in body) out.banner = imageOrNull(body.banner);
  if ('properties' in body)
    out.properties = stringList(body.properties, 'Propriedades');
  if ('defaultSlots' in body) out.defaultSlots = slotList(body.defaultSlots);
  if ('twoHanded' in body) out.twoHanded = !!body.twoHanded;
  if ('columns' in body) out.columns = stringList(body.columns, 'Colunas');
  if ('columnDefs' in body) {
    const result = cleanColumnDefs(body.columnDefs);
    if (!result.ok) return fail(result.errors.join(' '));
    out.columnDefs = result.defs;
  }
  return out;
}

/**
 * Valida `extra` de um item contra as colunas sem papel da categoria. Chave
 * sem coluna é recusada, salvo a que o item já guarda com o mesmo valor
 * (`stored`): dado antigo (marca do importador, coluna removida) não se perde
 * nem trava a edição de outro campo.
 */
export function cleanItemExtra(
  category: { columns?: unknown; columnDefs?: unknown },
  extra: Record<string, unknown>,
  stored: Record<string, unknown> | null = null
): Record<string, CellValue> {
  const custom = columnDefsOf(category).filter((def) => def.role === null);
  const known = new Set(custom.map((def) => def.id));
  const kept: Record<string, CellValue> = {};
  const unknown: string[] = [];
  for (const [key, value] of Object.entries(extra)) {
    if (known.has(key)) continue;
    if (
      stored &&
      Object.prototype.hasOwnProperty.call(stored, key) &&
      String(stored[key]).trim() === String(value)
    ) {
      kept[key] = stored[key] as CellValue;
    } else unknown.push(key);
  }
  if (unknown.length) {
    return fail(
      `Campos extras sem coluna nesta categoria: ${unknown.join(', ')}.`
    );
  }
  const { cells, errors } = cleanCells(custom, extra);
  if (errors.length) return fail(errors.map((e) => e.message).join(' '));
  return { ...kept, ...cells };
}

// ─── Colunas extras que perdem dados ───────────────────────────────────────

export interface IColumnImpact {
  key: string;
  label: string;
  // `null` = a coluna foi removida; texto = o novo nome.
  renamedTo: string | null;
  items: number;
}

/**
 * Que colunas extras somem ou mudam de nome entre `before` e `after`. Mudar
 * o nome muda a chave (`extra.<chave>`), então o valor gravado deixa de ser
 * lido: conta como perda, igual a remover.
 */
export function droppedColumns(
  before: string[],
  after: string[],
  extraKeys: Set<string>
): { key: string; label: string; renamedTo: string | null }[] {
  const kept = new Set(after);
  const keptKeys = new Set(after.map(columnKey));
  const dropped: { key: string; label: string; renamedTo: string | null }[] =
    [];
  before.forEach((label, i) => {
    const key = columnKey(label);
    if (!extraKeys.has(key) || keptKeys.has(key)) return;
    // Mesma posição, rótulo diferente: é uma renomeação.
    const renamed =
      !kept.has(label) && after.length === before.length ? after[i] : null;
    dropped.push({ key, label, renamedTo: renamed ?? null });
  });
  return dropped;
}

// ─── Rascunho de efeito (o construtor de efeitos do editor) ────────────────

/** Uma linha de efeito em edição: os campos de texto ainda não foram validados. */
export type EffectDraft = { type: ItemEffect['type'] } & Record<
  string,
  unknown
>;

const DRAFT_DEFAULTS: Record<ItemEffect['type'], Record<string, unknown>> = {
  damage: { dice: '', element: '', when: '' },
  condition: {
    condition: 'sleep',
    mode: 'apply',
    save: '',
    saveDc: '',
    duration: '',
    touch: false,
  },
  heal: { resource: 'hp', amount: '', slotLevel: '', alternative: false },
  modifier: { target: 'damage', value: '', unit: '' },
  element: { element: 'fogo', mode: 'attack' },
  ref: { effectId: '', name: '', scope: '' },
  custom: { text: '' },
};

export const newEffectDraft = (type: ItemEffect['type']): EffectDraft => ({
  type,
  ...DRAFT_DEFAULTS[type],
});

/** O efeito gravado como rascunho: números viram texto para o campo. */
export function draftOf(effect: ItemEffect): EffectDraft {
  const draft = {
    ...DRAFT_DEFAULTS[effect.type],
    ...(effect as unknown as Record<string, unknown>),
    type: effect.type,
  } as EffectDraft;
  for (const [key, value] of Object.entries(draft)) {
    if (typeof value === 'number') draft[key] = String(value);
  }
  return draft;
}

/** Mensagem de erro da linha, ou `null` se ela é um efeito válido. */
export function draftError(draft: EffectDraft, index: number): string | null {
  try {
    cleanEffect(draft, index);
    return null;
  } catch (error) {
    return error instanceof ItemInputError
      ? error.message.replace(/^Efeito \d+: /, '')
      : 'Efeito inválido.';
  }
}

/** O efeito saneado a partir do rascunho (só chame com `draftError` nulo). */
export const effectOfDraft = (draft: EffectDraft, index = 0) =>
  cleanEffect(draft, index);

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/** Linha `ref` sem `effectId` idêntica a uma que o rascunho já tinha. */
export const isUntouchedUnresolvedRef = (
  draft: EffectDraft,
  baseEffects: EffectDraft[] | undefined
) =>
  draft.type === 'ref' &&
  !text(draft.effectId) &&
  !!baseEffects?.some((base) => sameJson(base, draft));

/** O efeito a mandar: a linha de `ref` não resolvida e intacta vai como está. */
export function effectToSend(
  draft: EffectDraft,
  index: number,
  baseEffects: EffectDraft[] | undefined
): ItemEffect {
  if (isUntouchedUnresolvedRef(draft, baseEffects)) {
    return {
      type: 'ref',
      scope: text(draft.scope),
      forumKey: text(draft.forumKey),
      name: text(draft.name),
    };
  }
  return cleanEffect(draft, index);
}

/**
 * Troca por um marcador as linhas `ref` sem `effectId` que repetem uma já
 * gravada (importadas do fórum sem par no catálogo); `restore` as devolve
 * depois do saneamento.
 */
export function shelveStoredRefs(
  rows: unknown,
  stored: ItemEffect[]
): { rows: unknown; restore: (clean: ItemEffect[]) => ItemEffect[] } {
  if (!Array.isArray(rows)) return { rows, restore: (clean) => clean };
  const kept = new Map<number, ItemEffect>();
  const placeholder = { type: 'custom', text: '-' };
  const next = rows.map((row, i) => {
    if (!isRecord(row) || row.type !== 'ref' || text(row.effectId)) return row;
    const match = stored.find(
      (e) =>
        e.type === 'ref' &&
        !e.effectId &&
        e.scope === text(row.scope) &&
        e.forumKey === text(row.forumKey) &&
        e.name === text(row.name)
    );
    if (!match) return row;
    kept.set(i, match);
    return placeholder;
  });
  return {
    rows: next,
    restore: (clean) => clean.map((e, i) => kept.get(i) ?? e),
  };
}
