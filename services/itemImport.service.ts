import fs from 'node:fs';
import path from 'node:path';
import { Types, type AnyBulkWriteOperation, type Model } from 'mongoose';
import type { CellValue, IColumnDef } from '../lib/itemColumns';
import type { IItemSource, IItemWeapon, ItemSlot } from '../db/items/item.d';
import ItemModel from '../db/items/items';
import ItemEffectModel from '../db/itemEffects/itemEffects';
import ItemCategoryModel from '../db/itemCategories/itemCategories';
import ItemShopModel from '../db/itemShops/itemShops';
import { fingerprintOf } from './itemImportFingerprint';
import { fetchTopicHtml, parseTopicUrl } from './forumSheet.service';
import {
  FIELD_LABELS,
  describeValue,
  formDamageText,
  withTierBonus,
} from '../lib/itemFormat';
import { EVENTS_SHOP, formatCell } from '../lib/itemCatalog';
import { ROLE_TABLE } from '../lib/itemColumns';
import {
  columnsReportOf,
  extraOf,
  hasImageRole,
  livesInExtra,
  mergeExtra,
  planCategoryColumns,
  resolveColumnPlans,
  type ICategoryColumnsReport,
  type IPlannedColumns,
  type IStoredCategory,
} from '../lib/itemImportColumns';
import {
  assignUniqueSlugs,
  decode,
  parseEffectsTopic,
  parseShopTopic,
  resolveEffectRefs,
  slugify,
  type IEffectsTopicResult,
  type IForumEffect,
  type IItemCategory,
  type IItemWarning,
  type IParsedItem,
} from './itemTopic.service';
import { mergeProperties } from './itemMirror';

/**
 * Importação das lojas do fórum para o banco (fase 1 dos itens).
 *
 * O fórum é a fonte, mas o que a staff editou no app fica protegido:
 * - casa pela chave de origem (`source.key`), que não depende do slug;
 * - nunca apaga: o que sumiu da fonte vira `offShop`;
 * - não toca em registro de origem `app`;
 * - não sobrescreve campo listado em `curatedFields`;
 * - idempotente: sem mudança no fórum, a segunda execução não altera nada.
 *
 * `planAndApply` com `apply: false` só calcula e relata.
 */

export const FORUM_ORIGIN = 'https://isekaifantasy.forumbrasil.net';
const FIXTURES = path.join(process.cwd(), '__tests__', 'fixtures', 'items');

export type ShopFormat = 'v2' | 'legacy';

export interface IShopDef {
  id: string;
  slug: string;
  title: string;
  format: ShopFormat;
  /** Motivo da pausa: a loja não entra na importação sem `allowPaused`. */
  paused?: string;
}

export const SHOPS: readonly IShopDef[] = [
  {
    id: 't17',
    slug: 't17-loja-de-armas',
    title: 'Loja de Armas',
    format: 'v2',
  },
  {
    id: 't18',
    slug: 't18-loja-de-armaduras',
    title: 'Armaduras',
    format: 'v2',
  },
  { id: 't20', slug: 't20-loja-de-itens', title: 'Itens', format: 'legacy' },
  {
    id: 't24',
    slug: 't24-lojas-diversas',
    title: 'Lojas Diversas',
    format: 'legacy',
  },
  { id: 't53', slug: 't53-livraria', title: 'Livraria', format: 'legacy' },
];

/** Lojas que a importação conhece, com formato e pausa (para as telas). */
export const importableShops = (
  defs: readonly IShopDef[] = SHOPS
): {
  id: string;
  title: string;
  format: ShopFormat;
  slug: string;
  paused?: string;
}[] =>
  defs.map(({ id, title, format, slug, paused }) => ({
    id,
    title,
    format,
    slug,
    ...(paused ? { paused } : {}),
  }));
export const EFFECTS_SLUG = 't280-refinamento-e-efeitos-de-equipamentos';

// ─── Leitura das fontes ────────────────────────────────────────────────────

async function load(
  slug: string,
  offline: boolean,
  dir: string = FIXTURES
): Promise<string> {
  if (offline) return fs.readFileSync(path.join(dir, `${slug}.html`), 'utf8');
  return fetchTopicHtml(parseTopicUrl(`${FORUM_ORIGIN}/${slug}`));
}

/**
 * "Dado Oogie Boogie", do ItemDB do app. A imagem é um link do Discord que
 * expira: o item entra sem ícone e marcado para reenvio.
 */
export function eventItems(): {
  items: IParsedItem[];
  categories: IItemCategory[];
  warnings: IItemWarning[];
} {
  const name = 'Dado Oogie Boogie';
  const description = decode(
    'Um dado verde de 12 lados que é lançado em meio ao campo, seu resultado é um completo mistério até que seu número seja revelado.\n\nEfeito: Uma vez por dia, o jogador pode rolar o Dado do Oogie Boogie. O efeito será um dos mesmos que ocorreu durante o evento, mas todos voltados ao jogador que o utilizou, podendo ser uma sorte grande ou um azar infortuno'
  );
  const item: IParsedItem = {
    name,
    baseSlug: slugify(name),
    slug: slugify(name),
    kind: 'event',
    category: 'Itens de evento',
    categorySlug: 'itens-de-evento',
    topic: 'app',
    source: 'app',
    tier: null,
    tierRaw: null,
    price: null,
    availability: null,
    damage: null,
    armorClass: null,
    target: null,
    twoHanded: false,
    description,
    contentsText: null,
    contents: null,
    extra: {},
    effectText: null,
    effects: [],
    notes: [],
    // Link do Discord, que expira: não vira ícone.
    imageUrl:
      'https://media.discordapp.net/attachments/809553569464320030/1441550953689124874/ChatGPT_Image_21_de_nov._de_2025_19_07_55.png',
    flags: ['needs-image-reupload'],
  };
  const category: IItemCategory = {
    name: 'Itens de evento',
    slug: 'itens-de-evento',
    topic: 'app',
    kind: 'event',
    description: '',
    properties: [],
    banner: null,
    twoHanded: false,
    ignored: false,
    notes: [],
    headers: [],
    itemCount: 1,
  };
  return {
    items: [item],
    categories: [category],
    warnings: [
      {
        type: 'app-item',
        topic: 'app',
        item: name,
        message: `${name}: a imagem é um link do Discord que expira; item criado sem ícone, reenviar a imagem para o storage do app.`,
      },
    ],
  };
}

export interface IShopResult {
  id: string;
  title: string;
  categories: IItemCategory[];
  items: IParsedItem[];
}

export interface IItemSources {
  /**
   * O que foi carregado: `importItems` só marca `offShop` (e só bloqueia
   * lojas) dentro destes tópicos. Ausente = tudo.
   */
  scope?: { topics: string[] };
  shops: IShopResult[];
  effects: IEffectsTopicResult;
  events: ReturnType<typeof eventItems>;
  /** Todos os itens (lojas + app), com slug único e efeitos resolvidos. */
  items: IParsedItem[];
  categories: IItemCategory[];
  warnings: IItemWarning[];
}

/**
 * Lê o fórum ao vivo (ou as fixtures) e interpreta tudo; não toca no banco.
 *
 * - `shops`: só estas lojas (ids `t17`...). Sem ele, todas as não pausadas
 *   (com `allowPaused`, as pausadas também), mais os itens do
 *   app; com ele, só as lojas pedidas (o resto do catálogo fica de fora do
 *   plano e, portanto, intocado).
 * - `fixturesDir`: pasta com as páginas salvas (`<slug>.html`); com ela, `offline`
 *   fica ligado. O t280 que faltar na pasta vem das fixtures padrão.
 */
export async function loadItemSources(
  options: {
    offline?: boolean;
    shops?: string[];
    fixturesDir?: string;
    allowPaused?: boolean;
    /** Seções importáveis (padrão: as fixas), com o link atual de cada uma. */
    defs?: readonly IShopDef[];
  } = {}
): Promise<IItemSources> {
  const defs = options.defs ?? SHOPS;
  const dir = options.fixturesDir;
  const offline = options.offline ?? dir !== undefined;
  const wanted = options.shops;
  const unknown = (wanted ?? []).filter((id) => !defs.some((s) => s.id === id));
  if (unknown.length)
    throw new Error(`Loja desconhecida: ${unknown.join(', ')}.`);
  const paused = defs.filter((s) => s.paused && wanted?.includes(s.id));
  if (paused.length && !options.allowPaused) {
    throw new Error(
      `Loja pausada: ${paused.map((s) => `${s.id} (${s.paused})`).join(', ')}.`
    );
  }
  const selected = wanted
    ? defs.filter((s) => wanted.includes(s.id))
    : defs.filter((s) => options.allowPaused || !s.paused);
  if (selected.length === 0) throw new Error('Nenhuma loja selecionada.');
  const shops: IShopResult[] = [];
  const warnings: IItemWarning[] = [];

  // Leitura em paralelo; `Promise.all` mantém a ordem e a primeira falha.
  const pages = await Promise.all(
    selected.map((shop) => load(shop.slug, offline, dir))
  );

  for (const [index, shop] of selected.entries()) {
    const html = pages[index];
    const result = parseShopTopic(
      html,
      `${FORUM_ORIGIN}/${shop.slug}`,
      shop.id
    );
    // Categorias ignoradas (Caneleiras, por ora) não entram, nem os itens.
    const ignored = new Set(
      result.categories.filter((c) => c.ignored).map((c) => c.slug)
    );
    shops.push({
      id: shop.id,
      title: shop.title,
      categories: result.categories.filter((c) => !c.ignored),
      items: result.items.filter((i) => !ignored.has(i.categorySlug)),
    });
    // Colisões de slug são recalculadas sobre todas as lojas juntas, abaixo.
    warnings.push(
      ...result.warnings.filter(
        (w) => w.type !== 'duplicate-name' && w.type !== 'slug-collision'
      )
    );
  }

  const effectsHtml =
    offline && dir && !fs.existsSync(path.join(dir, `${EFFECTS_SLUG}.html`))
      ? await load(EFFECTS_SLUG, true)
      : await load(EFFECTS_SLUG, offline, dir);
  const effects = parseEffectsTopic(
    effectsHtml,
    `${FORUM_ORIGIN}/${EFFECTS_SLUG}`
  );
  warnings.push(...effects.warnings);

  // Carga parcial: o item do app não entra (não faz parte das lojas pedidas).
  const events = wanted
    ? { items: [], categories: [], warnings: [] }
    : eventItems();
  warnings.push(...events.warnings);

  const items = [...shops.flatMap((s) => s.items), ...events.items];
  warnings.push(...assignUniqueSlugs(items));
  warnings.push(...resolveEffectRefs(items, effects.effects));

  return {
    scope: { topics: selected.map((s) => s.id) },
    shops,
    effects,
    events,
    items,
    categories: [...shops.flatMap((s) => s.categories), ...events.categories],
    warnings,
  };
}

// ─── Parsed → documentos ───────────────────────────────────────────────────

type Doc = Record<string, unknown>;

interface IIncoming {
  key: string;
  origin: 'forum' | 'app';
  // Campos que a fonte manda e que a reimportação mantém em dia.
  managed: Doc;
  // Só na criação (o fórum nunca define: ícone, curadoria...).
  initial: Doc;
  // Item do formato novo: as chaves do `extra` que o fórum produz. O `extra` é
  // mesclado chave a chave (ver `mergeExtra`), não substituído.
  extraMerge?: { keys: string[]; invalid: string[] };
  // Item do formato novo: o valor de cada coluna da categoria, em texto, para
  // a tabela da prévia (só leitura; não é gravado).
  preview?: { categoryKey: string; cells: Record<string, string> };
}

const MAX_PREVIEW_CELL = 120;

const clip = (text: string): string =>
  text.length > MAX_PREVIEW_CELL
    ? `${text.slice(0, MAX_PREVIEW_CELL - 1)}…`
    : text;

// Campo do item (managed) e como ele vira texto, por papel de coluna.
const previewRoleText = (
  role: NonNullable<IColumnDef['role']>,
  managed: Doc
): string => {
  const field = ROLE_TABLE[role].field;
  if (role === 'damage') {
    const weapon = managed.weapon as { damage?: IItemWeapon['damage'] } | null;
    const d = weapon?.damage;
    return (d ? formDamageText(d) : null) || '—';
  }
  if (role === 'ac') return describeValue('armor', managed.armor);
  if (role === 'effects') {
    return managed.effectText
      ? describeValue('effectText', managed.effectText)
      : describeValue('effects', managed.effects);
  }
  if (role === 'image') return '—';
  return describeValue(field, managed[field]);
};

/** O que o item novo terá em cada coluna da categoria (ids das colunas). */
export function previewCells(
  plan: IPlannedColumns,
  managed: Doc,
  extra: Record<string, CellValue>
): Record<string, string> {
  const cells: Record<string, string> = {};
  for (const def of plan.defs) {
    const text = livesInExtra(def)
      ? (formatCell(def, extra[def.id]) ?? '—')
      : previewRoleText(def.role as NonNullable<IColumnDef['role']>, managed);
    cells[def.id] = clip(text);
  }
  return cells;
}

export const categoryKeyOf = (topic: string, slug: string): string =>
  `${topic}:${slug}`;

/** Onde o item encaixa. Só armas, escudos e armaduras ocupam espaço. */
export function defaultSlots(
  kind: IParsedItem['kind'],
  twoHanded: boolean
): ItemSlot[] {
  if (kind === 'weapon') return twoHanded ? ['hand', 'offhand'] : ['hand'];
  if (kind === 'shield') return ['offhand'];
  if (kind === 'armor') return ['torso'];
  return [];
}

const RANGE_PROPERTY = /^(?:dist[aâ]ncia|arremesso)\b:?\s*(.+)$/i;
const RELOAD_PROPERTY = /^recarrega?:\s*(.+)$/i;

export function weaponOf(
  item: IParsedItem,
  category: IItemCategory | undefined
): IItemWeapon | null {
  if (!item.damage) return null;
  const properties = category?.properties ?? [];
  const range =
    item.range ??
    item.extra.alcance ??
    properties.map((p) => p.match(RANGE_PROPERTY)?.[1]).find(Boolean) ??
    null;
  const reload =
    properties.map((p) => p.match(RELOAD_PROPERTY)?.[1]).find(Boolean) ?? null;
  const damage = withTierBonus(item.damage, item.tier);
  const twoHand = item.twoHandDamage
    ? withTierBonus(item.twoHandDamage, item.tier)
    : undefined;
  const modes = item.weaponModes
    ? item.weaponModes.map((m) => ({
        ...m,
        damage: withTierBonus(m.damage, item.tier),
      }))
    : undefined;
  return {
    damage,
    ...(twoHand ? { twoHand } : {}),
    ...(modes ? { modes, modesKind: item.weaponModesKind } : {}),
    range,
    extraRange: item.extra.alcanceExtra ?? null,
    shots: item.extra.tiros ?? null,
    reload,
  };
}

function packSizeOf(category: IItemCategory | undefined): number | null {
  for (const note of category?.notes ?? []) {
    const m = note.match(/x(\d+)\s+por compra/i);
    if (m) return Number(m[1]);
  }
  return null;
}

const sourceOf = (
  origin: 'forum' | 'app',
  topic: string,
  post: number | null,
  key: string
): IItemSource => ({ source: origin, topic, post, key });

function categoryIncoming(
  category: IItemCategory,
  columns?: IPlannedColumns
): IIncoming {
  const origin = category.topic === 'app' ? 'app' : 'forum';
  const key = categoryKeyOf(category.topic, category.slug);
  return {
    key,
    origin,
    managed: {
      name: category.name,
      slug: category.slug,
      key,
      topic: category.topic,
      kind: category.kind,
      banner: category.banner,
      description: category.description,
      properties: category.properties,
      defaultSlots:
        category.slots ?? defaultSlots(category.kind, category.twoHanded),
      twoHanded: category.twoHanded,
      columns: category.headers,
      // Fase 2: `columnDefs` é gerido SÓ na categoria do formato novo e já
      // mesclado (`resolveColumnPlans`): ids salvos preservados, ou as salvas
      // intactas se a staff as editou. Assim o plano grava quando `columnDefs`
      // não está curado e o protege quando está. A legada não o tem.
      ...(columns && columns.defs.length ? { columnDefs: columns.defs } : {}),
      notes: category.notes,
      source: sourceOf(origin, category.topic, null, key),
      offShop: false,
    },
    // A categoria do evento nasce na seção Eventos; depois disso a staff a move
    // como quiser (por isso é `initial`, nunca regravada).
    initial: {
      curatedFields: [],
      ...(origin === 'app' ? { shop: EVENTS_SHOP.key } : {}),
    },
  };
}

/** Chave estável do item: tópico, categoria e nome (com ordinal se repetido). */
function itemKeys(items: IParsedItem[]): Map<IParsedItem, string> {
  const seen = new Map<string, number>();
  const keys = new Map<IParsedItem, string>();
  for (const item of items) {
    const base = `${item.topic}:${item.categorySlug}:${item.baseSlug}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    keys.set(item, n === 1 ? base : `${base}-${n}`);
  }
  return keys;
}

/**
 * Pure: the fields the source manages for one parsed item, plus the icon the
 * item is born with. `plan` is the category's planned columns (new format).
 * `warnings` are filtered down to the ones that belong to this item.
 */
export function itemFieldsOf(
  item: IParsedItem,
  category: IItemCategory | undefined,
  categoryId: Types.ObjectId,
  plan: IPlannedColumns | undefined,
  key = '',
  warnings: IItemWarning[] = []
): {
  managed: Doc;
  initial: Doc;
  built: ReturnType<typeof extraOf> | null;
} {
  const origin = item.source;
  // Formato novo: o `extra` vem das células pelas colunas inferidas.
  const built = plan && plan.defs.length ? extraOf(plan, item) : null;
  const bonus =
    item.damage?.bonus || item.armorClass?.bonus
      ? (item.damage?.bonus ?? item.armorClass?.bonus ?? 0)
      : null;
  const own = [...warnings, ...(built?.warnings ?? [])]
    .filter(
      (w) =>
        w.item === item.name &&
        w.topic === item.topic &&
        (!w.category || w.category === item.category)
    )
    .map((w) => ({ type: w.type, message: w.message }));

  const managed: Doc = {
    name: item.name,
    slug: item.slug,
    kind: item.kind,
    categoryId,
    categoryKey: categoryKeyOf(item.topic, item.categorySlug),
    categoryName: item.category,
    // O item de evento (origem app, tópico interno 'app') mora na seção Eventos.
    shop: origin === 'app' ? EVENTS_SHOP.key : item.topic,
    tier: item.tier,
    tierRaw: item.tierRaw,
    enhancementBonus: bonus,
    price: item.price,
    availability: item.availability,
    // O que o kit traz vem na coluna "Conteúdo": é a descrição dele.
    description:
      item.description ?? (item.kind === 'kit' ? item.contentsText : null),
    slots: item.slots ?? defaultSlots(item.kind, item.twoHanded),
    twoHanded: item.twoHanded,
    properties: built
      ? mergeProperties(item.properties, category?.properties)
      : (category?.properties ?? []),
    weapon: weaponOf(item, category),
    armor: item.armorClass,
    target: item.target,
    extra: built ? built.extra : item.extra,
    packSize:
      item.packSize ?? (item.kind === 'ammo' ? packSizeOf(category) : null),
    effectText: item.effectText,
    effects: item.effects,
    notes: item.notes,
    contents: item.contents,
    source: sourceOf(origin, item.topic, item.post ?? null, key),
    offShop: false,
    flags: item.flags,
    warnings: own,
  };
  // O ícone é do app: a imagem do fórum é o banner da categoria, e a do item
  // de evento é um link do Discord que expira.
  // Formato novo (coluna de imagem): o ícone nasce da imagem da linha, só na
  // criação (a staff pode trocá-lo depois no app).
  const initial: Doc = {
    icon: hasImageRole(plan) ? (item.images?.[0] ?? null) : null,
    curatedFields: [],
  };
  return { managed, initial, built };
}

function itemIncoming(
  item: IParsedItem,
  key: string,
  category: IItemCategory | undefined,
  categoryId: Types.ObjectId,
  warnings: IItemWarning[],
  columns?: IPlannedColumns
): IIncoming {
  const { managed, initial, built } = itemFieldsOf(
    item,
    category,
    categoryId,
    columns,
    key,
    warnings
  );
  const incoming: IIncoming = {
    key,
    origin: item.source,
    managed,
    initial,
    ...(built
      ? { extraMerge: { keys: built.keys, invalid: built.invalid } }
      : {}),
  };
  if (built && columns) {
    incoming.preview = {
      categoryKey: categoryKeyOf(item.topic, item.categorySlug),
      cells: previewCells(columns, incoming.managed, built.extra),
    };
  }
  return incoming;
}

/**
 * Entradas de efeito prontas para gravar. Chave repetida: vale o efeito de
 * topo (não sub-item, não repetido na seção) e, entre iguais, o primeiro.
 */
function effectIncomings(effects: IForumEffect[]): {
  incoming: IIncoming[];
  dropped: IForumEffect[];
} {
  const rank = (e: IForumEffect) =>
    e.subEntryOf ? 2 : e.duplicateInSection ? 1 : 0;
  const winner = new Map<string, IForumEffect>();
  for (const effect of effects) {
    const current = winner.get(effect.id);
    if (!current || rank(effect) < rank(current)) winner.set(effect.id, effect);
  }
  const dropped = effects.filter((e) => winner.get(e.id) !== e);
  const incoming = [...winner.values()].map((e): IIncoming => ({
    key: e.id,
    origin: 'forum',
    managed: {
      key: e.id,
      scope: e.scope,
      section: e.section,
      name: e.name,
      description: e.description,
      mechanics: e.mechanics,
      subEntryOf: e.subEntryOf,
      source: sourceOf('forum', 't280', null, e.id),
      offShop: false,
    },
    initial: { curatedFields: [] },
  }));
  return { incoming, dropped };
}

// ─── Comparação e sincronização ────────────────────────────────────────────

function stable(value: unknown): string {
  const canon = (v: unknown): unknown => {
    if (v === undefined) return null;
    if (v instanceof Types.ObjectId) return v.toHexString();
    if (v instanceof Date) return v.toISOString();
    if (Array.isArray(v)) return v.map(canon);
    if (v && typeof v === 'object') {
      const source = v as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(source)
          .sort()
          .filter((k) => source[k] !== undefined)
          .map((k) => [k, canon(source[k])])
      );
    }
    return v;
  };
  return JSON.stringify(canon(value));
}

export interface ISyncCounts {
  created: number;
  updated: number;
  /** Itens com mudança vinda do fórum travada por `curatedFields`, sem gravar. */
  protected: number;
  /** Quantos campos curados seguraram uma mudança (soma). */
  blockedFields: number;
  /** Marcados `offShop` agora (já estavam fora da loja não contam). */
  offShop: number;
  /** Voltaram à loja (offShop true → false). */
  restored: number;
  unchanged: number;
  /** App: existentes que o importador deixou como estão. */
  appUntouched: number;
  /** Item achado pelo slug depois que a chave mudou (categoria renomeada). */
  adopted: number;
}

/** Uma mudança de campo para a prévia: texto curto antes e depois. */
export interface IImportChange {
  field: string;
  label: string;
  before: string;
  after: string;
  /** A staff editou o campo no app: a importação não o grava. */
  protected: boolean;
}

export type ImportStatus =
  'created' | 'updated' | 'protected' | 'offShop' | 'unchanged';

/** Um registro na prévia: o que acontece com ele e campo a campo o porquê. */
export interface IImportDetail {
  status: ImportStatus;
  key: string;
  name: string;
  /** Categoria (item), escopo (efeito) ou tópico (categoria). */
  group: string;
  changes: IImportChange[];
  /** Item novo de categoria do formato novo: a categoria e o valor de cada coluna dela. */
  categoryKey?: string;
  cells?: Record<string, string>;
}

export interface IEntityReport extends ISyncCounts {
  label: string;
  before: { total: number; offShop: number };
  after: { total: number; offShop: number };
  protectedList: string[];
  details: IImportDetail[];
}

interface IExisting extends Doc {
  _id: Types.ObjectId;
  slug?: string;
  name?: string;
  offShop?: boolean;
  curatedFields?: string[];
  source?: IItemSource;
}

const groupOf = (managed: Doc): string =>
  String(managed.categoryName ?? managed.scope ?? managed.topic ?? '');

// Campo sem rótulo (controle interno: chave, slug, ids) fica fora do antes →
// depois; o registro continua contando como atualizado.
const changeOf = (
  field: string,
  before: unknown,
  after: unknown,
  isProtected: boolean
): IImportChange | null => {
  const label = FIELD_LABELS[field];
  if (!label) return null;
  return {
    field,
    label,
    before: describeValue(field, before),
    after: describeValue(field, after),
    protected: isProtected,
  };
};

/** Um item existente cujo que as fichas leem muda na importação. */
export interface ISheetImpact {
  key: string;
  name: string;
  group: string;
  fields: string[];
}

// O que a ficha lê do item (`lib/sheetItems`): espaços, mãos, propriedades,
// dano, CA, pacote, tipo e efeitos.
const SHEET_FIELDS = [
  'slots',
  'twoHanded',
  'properties',
  'weapon',
  'armor',
  'packSize',
  'kind',
  'effects',
];

interface IPlan {
  report: IEntityReport;
  ops: AnyBulkWriteOperation<Doc>[];
  idByKey: Map<string, Types.ObjectId>;
  sheetImpact: ISheetImpact[];
}

async function planSync(
  label: string,
  model: Model<Doc>,
  incoming: IIncoming[],
  options: {
    adoptBySlug?: boolean;
    uniqueSlugs?: boolean;
    // Só o que está no escopo carregado pode virar `offShop` ou ser adotado.
    inScope?: (doc: IExisting) => boolean;
    sheetFields?: string[];
  } = {}
): Promise<IPlan> {
  const inScope = options.inScope ?? (() => true);
  const sheetImpact: ISheetImpact[] = [];
  const existing = (await model.find().lean()) as unknown as IExisting[];
  const byKey = new Map<string, IExisting>();
  for (const doc of existing)
    if (doc.source?.key) byKey.set(doc.source.key, doc);

  const incomingKeys = new Set(incoming.map((i) => i.key));
  // Candidatos a "mudou de chave": itens do fórum que sumiram da fonte.
  const vanished = new Map<string, IExisting>();
  for (const doc of existing) {
    if (doc.source?.source !== 'forum' || !doc.source.key) continue;
    if (!inScope(doc)) continue;
    if (!incomingKeys.has(doc.source.key) && doc.slug)
      vanished.set(doc.slug, doc);
  }

  const counts: ISyncCounts = {
    created: 0,
    updated: 0,
    protected: 0,
    blockedFields: 0,
    offShop: 0,
    restored: 0,
    unchanged: 0,
    appUntouched: 0,
    adopted: 0,
  };
  const protectedList: string[] = [];
  const details: IImportDetail[] = [];
  const ops: AnyBulkWriteOperation<Doc>[] = [];
  const idByKey = new Map<string, Types.ObjectId>();
  const matched = new Set<string>();
  let newOffShop = 0;
  let restored = 0;

  // Passo 1: casa cada entrada com um documento existente (ou nenhum).
  const resolved: { entry: IIncoming; doc?: IExisting; adopted: boolean }[] =
    [];
  for (const entry of incoming) {
    let doc = byKey.get(entry.key);
    let adopted = false;
    if (!doc && entry.origin === 'forum' && options.adoptBySlug) {
      const slug = entry.managed.slug as string;
      const candidate = vanished.get(slug);
      if (candidate && !matched.has(candidate.source?.key ?? '')) {
        doc = candidate;
        adopted = true;
        vanished.delete(slug);
      }
    }
    if (doc) matched.add(doc.source?.key ?? entry.key);
    resolved.push({ entry, doc, adopted });
  }

  // Passo 2 (itens): slug final sem colidir com nenhum outro documento. Slugs
  // de quem o importador não reescreve (app, curado, fora da loja sem
  // correspondência) ficam reservados; o resto recebe o slug da fonte ou, em
  // conflito, um sufixo -2, -3... na ordem da fonte (idempotente: o documento
  // que já tem o sufixo o recupera, pois o próprio slug dele não é reservado).
  const finalSlug = new Map<string, string>();
  if (options.uniqueSlugs) {
    const rewritten = new Set<string>();
    const reserved = new Set<string>();
    for (const { entry, doc } of resolved) {
      if (!doc) continue;
      const touchable =
        doc.source?.source !== 'app' &&
        entry.origin !== 'app' &&
        !(doc.curatedFields ?? []).includes('slug');
      if (touchable) rewritten.add(String(doc._id));
    }
    for (const doc of existing) {
      if (doc.slug && !rewritten.has(String(doc._id))) reserved.add(doc.slug);
    }
    for (const { entry, doc } of resolved) {
      const base = entry.managed.slug as string;
      if (doc && !rewritten.has(String(doc._id))) continue;
      let slug = base;
      let n = 2;
      while (reserved.has(slug)) slug = `${base}-${n++}`;
      reserved.add(slug);
      finalSlug.set(entry.key, slug);
    }
  }

  // Passo 3: operações. Ordem: slugs provisórios (resolvem trocas), updates,
  // marcações offShop e, por fim, inserts (que podem tomar slugs liberados).
  const tempOps: AnyBulkWriteOperation<Doc>[] = [];
  const updateOps: AnyBulkWriteOperation<Doc>[] = [];
  const insertOps: AnyBulkWriteOperation<Doc>[] = [];

  for (const { entry, doc, adopted } of resolved) {
    const slug = finalSlug.get(entry.key);
    const managed =
      slug === undefined ? entry.managed : { ...entry.managed, slug };

    if (!doc) {
      const _id = new Types.ObjectId();
      idByKey.set(entry.key, _id);
      counts.created += 1;
      details.push({
        status: 'created',
        key: entry.key,
        name: String(managed.name ?? entry.key),
        group: groupOf(managed),
        changes: Object.entries(managed)
          .map(([field, value]) => changeOf(field, null, value, false))
          .filter((c): c is IImportChange => c !== null && c.after !== '—'),
        ...(entry.preview
          ? {
              categoryKey: entry.preview.categoryKey,
              cells: entry.preview.cells,
            }
          : {}),
      });
      insertOps.push({
        insertOne: { document: { _id, ...entry.initial, ...managed } },
      });
      continue;
    }

    idByKey.set(entry.key, doc._id);

    // O que veio do app nunca é tocado pelo importador.
    if (doc.source?.source === 'app' || entry.origin === 'app') {
      counts.appUntouched += 1;
      continue;
    }

    const curated = new Set(doc.curatedFields ?? []);
    const set: Doc = {};
    const changes: IImportChange[] = [];
    let blocked = 0;
    for (const [field, value] of Object.entries(managed)) {
      if (field === 'extra' && entry.extraMerge) {
        const merged = mergeExtra(
          doc.extra,
          value as Record<string, unknown>,
          entry.extraMerge,
          curated
        );
        blocked += merged.blocked ? 1 : 0;
        if (stable(doc.extra ?? {}) !== stable(merged.extra)) {
          set.extra = merged.extra;
          const change = changeOf('extra', doc.extra, merged.extra, false);
          if (change) changes.push(change);
        } else if (merged.blocked) {
          const change = changeOf('extra', doc.extra, value, true);
          if (change) changes.push(change);
        }
        continue;
      }
      if (stable(doc[field]) === stable(value)) continue;
      const isBlocked = curated.has(field);
      if (isBlocked) blocked += 1;
      else set[field] = value;
      const change = changeOf(field, doc[field], value, isBlocked);
      if (change) changes.push(change);
    }
    counts.blockedFields += blocked;
    const detail = (status: ImportStatus): IImportDetail => ({
      status,
      key: entry.key,
      name: String(doc.name ?? entry.key),
      group: groupOf(managed),
      changes,
    });

    if (Object.keys(set).length) {
      if (adopted) counts.adopted += 1;
      counts.updated += 1;
      const touched = Object.keys(set).filter((f) =>
        (options.sheetFields ?? []).includes(f)
      );
      if (touched.length) {
        sheetImpact.push({
          key: entry.key,
          name: String(doc.name ?? entry.key),
          group: groupOf(managed),
          fields: touched,
        });
      }
      if (doc.offShop === true && set.offShop === false) restored += 1;
      if ('slug' in set) {
        tempOps.push({
          updateOne: {
            filter: { _id: doc._id },
            update: { $set: { slug: `__tmp__${String(doc._id)}` } },
          },
        });
      }
      updateOps.push({
        updateOne: { filter: { _id: doc._id }, update: { $set: set } },
      });
      details.push(detail('updated'));
    } else if (blocked) {
      counts.protected += 1;
      protectedList.push(String(doc.name ?? entry.key));
      details.push(detail('protected'));
    } else {
      counts.unchanged += 1;
      details.push(detail('unchanged'));
    }
  }

  // Nunca apaga: o que sumiu da fonte fica fora da loja.
  for (const doc of existing) {
    const key = doc.source?.key;
    if (doc.source?.source !== 'forum' || !key) continue;
    if (incomingKeys.has(key) || matched.has(key)) continue;
    if (!inScope(doc)) continue;
    if (doc.offShop === true) continue;
    newOffShop += 1;
    details.push({
      status: 'offShop',
      key,
      name: String(doc.name ?? key),
      group: String(doc.categoryName ?? doc.scope ?? doc.topic ?? ''),
      changes: [],
    });
    updateOps.push({
      updateOne: {
        filter: { _id: doc._id },
        update: { $set: { offShop: true } },
      },
    });
  }
  counts.offShop = newOffShop;
  counts.restored = restored;
  ops.push(...tempOps, ...updateOps, ...insertOps);

  const beforeOff = existing.filter((d) => d.offShop === true).length;
  const report: IEntityReport = {
    label,
    ...counts,
    before: { total: existing.length, offShop: beforeOff },
    after: {
      total: existing.length + counts.created,
      offShop: beforeOff + newOffShop - restored,
    },
    protectedList,
    details,
  };
  return { report, ops, idByKey, sheetImpact };
}

export interface IItemModels {
  items: Model<Doc>;
  effects: Model<Doc>;
  categories: Model<Doc>;
  /** Optional: when present, custom shops are loaded for `loadCsvSnapshot`. */
  itemShops?: Model<Doc>;
}

/**
 * Garante a seção Eventos em `itemshops` (idempotente: só cria se faltar, no
 * fim da ordem). Devolve true se criou. Usada pela importação completa e pela
 * migração, nunca pela prévia.
 */
export async function ensureEventsShop(shops: Model<Doc>): Promise<boolean> {
  if (await shops.exists({ key: EVENTS_SHOP.key })) return false;
  const last = (await shops
    .findOne()
    .sort({ order: -1 })
    .select('order')
    .lean()) as { order?: number } | null;
  const result = await shops.updateOne(
    { key: EVENTS_SHOP.key },
    {
      $setOnInsert: {
        key: EVENTS_SHOP.key,
        name: EVENTS_SHOP.name,
        label: EVENTS_SHOP.label,
        order: last ? (last.order ?? 0) + 1 : 0,
      },
    },
    { upsert: true }
  );
  return result.upsertedCount > 0;
}

export const defaultModels = (): IItemModels => ({
  items: ItemModel as unknown as Model<Doc>,
  effects: ItemEffectModel as unknown as Model<Doc>,
  categories: ItemCategoryModel as unknown as Model<Doc>,
  itemShops: ItemShopModel as unknown as Model<Doc>,
});

/** Uma loja que a importação não aplica: leu pouco demais para ser confiável. */
export interface IBlockedShop {
  id: string;
  title: string;
  /** Itens que o fórum devolveu agora / que a loja tinha no banco. */
  loaded: number;
  had: number;
  reason: string;
}

export interface IShopReport {
  id: string;
  title: string;
  format: ShopFormat;
  /** Itens lidos agora / itens da loja no banco (forum, fora de offShop). */
  loaded: number;
  had: number;
  blocked: boolean;
  paused?: string;
}

/** Perder mais da metade dos itens da loja de uma vez é leitura quebrada. */
export const MAX_SHOP_LOSS = 0.5;

export interface IImportReport {
  apply: boolean;
  categories: IEntityReport;
  effects: IEntityReport;
  items: IEntityReport;
  droppedEffects: string[];
  /** Colunas inferidas por categoria do formato novo. */
  columns: ICategoryColumnsReport[];
  /** Itens existentes cujo dado lido pelas fichas muda. */
  sheetImpact: ISheetImpact[];
  /** Lojas que não foram aplicadas (nem o `offShop` delas). */
  blockedShops: IBlockedShop[];
  /** Uma linha por loja carregada, para as telas. */
  shops: IShopReport[];
  /** Células que a coluna recusou (item continua, sem o valor). */
  cellWarnings: string[];
  /** Algo gravado ou marcado: false na segunda execução sem mudança no fórum. */
  changed: boolean;
}

/** Lojas que leram 0 itens ou perderam mais da metade do que tinham. */
async function blockedShopsOf(
  sources: IItemSources,
  items: Model<Doc>
): Promise<{ blocked: IBlockedShop[]; shops: IShopReport[] }> {
  const blocked: IBlockedShop[] = [];
  const stats: IShopReport[] = [];
  for (const shop of sources.shops) {
    const loaded = sources.items.filter((i) => i.topic === shop.id).length;
    const had = await items.countDocuments({
      'source.source': 'forum',
      'source.topic': shop.id,
      offShop: { $ne: true },
    });
    let reason = '';
    if (loaded === 0) reason = 'a leitura não trouxe nenhum item';
    else if (had > 0 && loaded < had * (1 - MAX_SHOP_LOSS)) {
      reason = `a leitura perdeu mais de ${MAX_SHOP_LOSS * 100}% dos itens da loja`;
    }
    if (reason) {
      blocked.push({ id: shop.id, title: shop.title, loaded, had, reason });
    }
    const def = SHOPS.find((s) => s.id === shop.id);
    stats.push({
      id: shop.id,
      title: shop.title,
      // Seção criada pela staff não está em SHOPS: só nasce no formato novo.
      format: def?.format ?? 'v2',
      loaded,
      had,
      blocked: reason !== '',
      ...(def?.paused ? { paused: def.paused } : {}),
    });
  }
  return { blocked, shops: stats };
}

/**
 * Planeja e, com `apply`, grava categorias, efeitos e itens (nessa ordem).
 * `models` existe para o teste apontar para coleções temporárias.
 *
 * Só mexe no que foi carregado (`sources.scope`): item de loja que não veio
 * não vira `offShop`. Loja que leu 0 itens ou perdeu mais da metade não é
 * aplicada (nem seu `offShop`): fica em `blockedShops`.
 */
/**
 * O plano de agora difere do que a staff aprovou: nada foi gravado. Leva o
 * relatório do plano novo.
 */
export class PlanChangedError extends Error {
  constructor(public report: IImportReport) {
    super('plan-changed');
  }
}

export async function importItems(
  sources: IItemSources,
  options: {
    apply?: boolean;
    models?: IItemModels;
    /**
     * Só com `apply`: impressão digital do plano aprovado. O plano é refeito
     * nesta mesma passada e, se a impressão digital diferir, lança
     * `PlanChangedError` antes de gravar qualquer coisa.
     */
    expectedFingerprint?: string;
  } = {}
): Promise<IImportReport> {
  const apply = options.apply ?? false;
  const models = options.models ?? defaultModels();

  const { blocked: blockedShops, shops: shopStats } = await blockedShopsOf(
    sources,
    models.items
  );
  const blockedIds = new Set(blockedShops.map((b) => b.id));
  const topics = sources.scope ? new Set(sources.scope.topics) : null;
  const inScope = (doc: IExisting) => {
    const topic = doc.source?.topic ?? '';
    return (!topics || topics.has(topic)) && !blockedIds.has(topic);
  };
  const categories = sources.categories.filter((c) => !blockedIds.has(c.topic));
  const sourceItems = sources.items.filter((i) => !blockedIds.has(i.topic));

  // As categorias existentes, lidas ANTES de planejar: as colunas salvas, os
  // cabeçalhos da importação anterior e a curadoria decidem o que o plano faz.
  const stored = new Map<string, IStoredCategory>();
  for (const doc of (await models.categories
    .find()
    .select('source.key columnDefs columns curatedFields')
    .lean()) as unknown as (IExisting & IStoredCategory)[]) {
    if (!doc.source?.key) continue;
    stored.set(doc.source.key, {
      columnDefs: Array.isArray(doc.columnDefs) ? doc.columnDefs : undefined,
      columns: Array.isArray(doc.columns) ? doc.columns : [],
      curatedFields: doc.curatedFields ?? [],
    });
  }
  const columnPlans = resolveColumnPlans(
    planCategoryColumns(categories, sourceItems),
    stored
  );
  const categoryPlan = await planSync(
    'Categorias',
    models.categories,
    categories.map((c) =>
      categoryIncoming(c, columnPlans.get(categoryKeyOf(c.topic, c.slug)))
    ),
    { inScope }
  );
  const categoryByKey = new Map(
    categories.map((c) => [categoryKeyOf(c.topic, c.slug), c])
  );

  const { incoming: effectEntries, dropped } = effectIncomings(
    sources.effects.effects
  );
  const effectPlan = await planSync('Efeitos', models.effects, effectEntries);

  const keys = itemKeys(sourceItems);
  const itemEntries = sourceItems.map((item) => {
    const categoryKey = categoryKeyOf(item.topic, item.categorySlug);
    const categoryId =
      categoryPlan.idByKey.get(categoryKey) ?? new Types.ObjectId();
    return itemIncoming(
      item,
      keys.get(item) as string,
      categoryByKey.get(categoryKey),
      categoryId,
      sources.warnings,
      columnPlans.get(categoryKey)
    );
  });
  const itemPlan = await planSync('Itens', models.items, itemEntries, {
    adoptBySlug: true,
    uniqueSlugs: true,
    inScope,
    sheetFields: SHEET_FIELDS,
  });

  const columns = [...columnPlans.values()].map((plan) =>
    columnsReportOf(plan)
  );

  const reports = [categoryPlan.report, effectPlan.report, itemPlan.report];
  const report: IImportReport = {
    apply,
    categories: categoryPlan.report,
    effects: effectPlan.report,
    items: itemPlan.report,
    droppedEffects: dropped.map((e) => `${e.id} (${e.section})`),
    columns,
    sheetImpact: itemPlan.sheetImpact,
    blockedShops,
    shops: shopStats,
    cellWarnings: itemEntries.flatMap((entry) =>
      (entry.managed.warnings as { type: string; message: string }[])
        .filter((w) => w.type === 'cell-invalid')
        .map((w) => w.message)
    ),
    changed: reports.some((r) => r.created + r.updated + r.offShop > 0),
  };

  if (apply) {
    if (
      options.expectedFingerprint !== undefined &&
      fingerprintOf({ ...report, apply: false }) !== options.expectedFingerprint
    ) {
      throw new PlanChangedError({ ...report, apply: false });
    }
    const writes: [Model<Doc>, IPlan][] = [
      [models.categories, categoryPlan],
      [models.effects, effectPlan],
      [models.items, itemPlan],
    ];
    // O item de evento só entra na carga completa; a seção dele vem junto.
    if (sources.events.items.length && models.itemShops) {
      await ensureEventsShop(models.itemShops);
    }
    for (const [model, plan] of writes) {
      if (plan.ops.length) await model.bulkWrite(plan.ops, { ordered: true });
    }
  }
  return report;
}
