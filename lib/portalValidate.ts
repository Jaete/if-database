import type {
  IPortalAction,
  IPortalBlock,
  IPortalBlockSource,
  IPortalCharacter,
  IPortalContent,
  IPortalEvent,
  IPortalHeading,
  IPortalNews,
  IPortalQuest,
  IPortalOnlineBlock,
  IPortalRegion,
  IPortalRow,
  IPortalSection,
  IPortalSpotlightBlock,
  IPortalSpotlightSlide,
  IPortalStep,
  IPortalTopic,
  PortalFeedKey,
  PortalShortcut,
  PortalTone,
  PortalViewer,
} from '../db/portal/portal';
import { isUploadedImageUrl } from './imageUrl';
import { PORTAL_CONTENT } from './portalContent';
import {
  PORTAL_FEED_LIMITS,
  PORTAL_FEEDS,
  PORTAL_SHORTCUT_KEYS,
  isPortalFeedKey,
  isPortalShortcut,
} from './portalFeeds';
import { upgradePortalContent } from './portalMigrate';
import { isPortalViewer } from './portalViewers';
import {
  PORTAL_ART_FILES,
  PORTAL_BLOCK_ID,
  PORTAL_BLOCK_ITEMS,
  PORTAL_BLOCK_TYPES,
  PORTAL_JSON_MAX,
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_ONLINE,
  PORTAL_RESERVED_IDS,
  PORTAL_ROWS_MIN,
  PORTAL_ROOT_ANCHOR,
  PORTAL_ROW_ID,
  PORTAL_SPOTLIGHT,
  PORTAL_TEXT,
  PORTAL_TONES,
  measurePortalJson,
  portalSizeMessage,
} from './portalLimits';

export interface IPortalError {
  path: string;
  message: string;
}

export type PortalValidation =
  { ok: true; content: IPortalContent } | { ok: false; errors: IPortalError[] };

// Key of a menu dialog (`sections`); the editor validates with the same regex.
export const SECTION_KEY = /^[a-z0-9-]{1,32}$/;
export const ITEM_ID = /^[a-z0-9-]{1,64}$/;
const HREF_FORBIDDEN = /[\u0000- \u007f-\u009f\\]/;
// Control characters other than \n (kept only in long copy).
const TEXT_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
const HASH_NAME = /^#[a-z0-9-]{1,32}$/;

/**
 * The only hrefs the portal accepts: `#anchor` of the page, `/forum-path`,
 * `https://…`. Everything else (javascript:, data:, http:, //host, /\host…) is
 * refused. Returns the value or null. Anchors are dynamic: `#inicio` plus the
 * ids of the blocks in `anchors`. `anyHash` also lets `#section` through (nav
 * items that open a dialog).
 */
export function normalizePortalHref(
  value: unknown,
  {
    anyHash = false,
    anchors,
  }: {
    anyHash?: boolean;
    // `#id` of every block of the content (plus `#inicio`, always valid).
    anchors?: ReadonlySet<string>;
  } = {}
): string | null {
  if (typeof value !== 'string') return null;
  if (value.length === 0 || HREF_FORBIDDEN.test(value)) return null;
  if (value.startsWith('#')) {
    if (value === PORTAL_ROOT_ANCHOR || anchors?.has(value)) return value;
    return anyHash && HASH_NAME.test(value) ? value : null;
  }
  if (value.startsWith('/')) {
    if (value.length > 300 || value.startsWith('//')) return null;
    try {
      return new URL(value, 'https://x').host === 'x' ? value : null;
    } catch {
      return null;
    }
  }
  if (/^https:\/\//.test(value)) {
    if (value.length > 2000) return null;
    try {
      const url = new URL(value);
      if (url.protocol !== 'https:' || !url.hostname) return null;
      if (url.username || url.password) return null;
      return value;
    } catch {
      return null;
    }
  }
  return null;
}

/** Art shipped in public/portal, or an image uploaded to the app. Nothing external. */
export function isPortalImage(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    (PORTAL_ART_FILES.includes(value) || isUploadedImageUrl(value))
  );
}

// Art used by the tolerant read when a stored image is invalid.
const FALLBACK_ART = {
  logo: '/portal/isekai-logo.webp',
  hero: '/portal/hero.webp',
  map: '/portal/map.webp',
  footer: '/portal/footer.webp',
  steps: '/portal/trail.webp',
  regions: '/portal/map.webp',
  quests: '/portal/rift.webp',
  news: '/portal/book.webp',
  events: '/portal/festival.webp',
  characters: '/portal/kael.webp',
} as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const MAX_ERRORS = 200;

class Reader {
  errors: IPortalError[] = [];
  // Every item/nav/social id seen so far: ids are unique in the whole content.
  usedIds = new Set<string>();
  constructor(
    readonly lenient: boolean,
    private anchors: ReadonlySet<string> = new Set()
  ) {}

  fail(path: string, message: string) {
    // Capped: a hostile body must not turn into tens of thousands of errors.
    if (this.errors.length < MAX_ERRORS) this.errors.push({ path, message });
  }

  obj(
    v: unknown,
    path: string,
    required: string[],
    optional: string[] = []
  ): Record<string, unknown> | null {
    if (!isRecord(v)) {
      this.fail(path, 'Precisa ser um objeto.');
      return null;
    }
    const known = [...required, ...optional];
    for (const key of Object.keys(v)) {
      if (!known.includes(key)) {
        this.fail(path ? `${path}.${key}` : key, 'Campo desconhecido.');
      }
    }
    return v;
  }

  str(v: unknown, path: string, max: number, multiline = false): string {
    if (typeof v !== 'string') {
      this.fail(path, 'Precisa ser um texto.');
      return '';
    }
    const text = v.trim();
    if (text.length === 0) {
      this.fail(path, 'Não pode ficar vazio.');
    } else if (text.length > max) {
      this.fail(path, `Passa de ${max} caracteres.`);
    } else if (
      (multiline ? TEXT_CONTROL : /[\u0000-\u001f\u007f]/).test(text)
    ) {
      this.fail(path, 'Tem caracteres inválidos.');
    }
    return text;
  }

  int(v: unknown, path: string, max: number): number {
    if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > max) {
      this.fail(path, `Precisa ser um inteiro entre 0 e ${max}.`);
      return 0;
    }
    return v;
  }

  href(v: unknown, path: string, anyHash = false): string {
    const value = typeof v === 'string' ? v.trim() : v;
    const ok = normalizePortalHref(value, { anyHash, anchors: this.anchors });
    if (ok !== null) return ok;
    if (!this.lenient) {
      this.fail(
        path,
        typeof value === 'string' && HASH_NAME.test(value)
          ? 'Esse destino não existe mais. Escolha outro.'
          : 'Link inválido.'
      );
    }
    return '';
  }

  nullableHref(v: unknown, path: string): string | null {
    if (v === null) return null;
    return this.href(v, path) || null;
  }

  image(v: unknown, path: string, fallback: string): string {
    const value = typeof v === 'string' ? v.trim() : v;
    if (isPortalImage(value)) return value;
    if (!this.lenient) {
      this.fail(path, 'Imagem inválida: use uma arte do portal ou um envio.');
    }
    return fallback;
  }

  tone(v: unknown, path: string): PortalTone {
    if ((PORTAL_TONES as readonly string[]).includes(v as string)) {
      return v as PortalTone;
    }
    this.fail(path, 'Tom inválido.');
    return 'slate';
  }

  action(v: unknown, path: string): IPortalAction {
    const o = this.obj(v, path, ['label', 'href']) ?? {};
    return {
      label: this.str(o.label, `${path}.label`, PORTAL_TEXT.label),
      href: this.href(o.href, `${path}.href`),
    };
  }

  list<T>(
    v: unknown,
    path: string,
    min: number,
    max: number,
    item: (raw: unknown, at: string, index: number) => T
  ): T[] {
    if (!Array.isArray(v)) {
      this.fail(path, 'Precisa ser uma lista.');
      return [];
    }
    if (v.length < min) this.fail(path, `Precisa de ao menos ${min}.`);
    if (v.length > max) {
      this.fail(path, `Passa de ${max} itens.`);
      return [];
    }
    return v.map((raw, index) => item(raw, `${path}[${index}]`, index));
  }

  strings(
    v: unknown,
    path: string,
    min: number,
    max: number,
    maxLength: number
  ): string[] {
    return this.list(v, path, min, max, (raw, at) =>
      this.str(raw, at, maxLength)
    );
  }

  // Every item of a list carries an id: invalid ones fail, missing ones are
  // generated, duplicates (in the whole content) fail.
  withIds<T extends { id: string }>(
    items: T[],
    raws: unknown,
    path: string,
    prefix: string
  ): T[] {
    const rawList = Array.isArray(raws) ? raws : [];
    items.forEach((_, index) => {
      const raw = rawList[index];
      const given = isRecord(raw) ? raw.id : undefined;
      if (given === undefined) return;
      if (typeof given !== 'string' || !ITEM_ID.test(given)) {
        this.fail(`${path}[${index}].id`, 'Identificador inválido.');
        return;
      }
      if (this.usedIds.has(given)) {
        this.fail(`${path}[${index}].id`, 'Identificador repetido.');
      }
      this.usedIds.add(given);
    });
    return items.map((item, index) => {
      const raw = rawList[index];
      const given = isRecord(raw) ? raw.id : undefined;
      if (typeof given === 'string' && ITEM_ID.test(given)) {
        return { ...item, id: given };
      }
      let id: string;
      do {
        id = `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
      } while (this.usedIds.has(id));
      this.usedIds.add(id);
      return { ...item, id };
    });
  }
}

const T = PORTAL_TEXT;
const MAX = PORTAL_LIST_MAX;
const MIN = PORTAL_LIST_MIN;
const ITEMS = PORTAL_BLOCK_ITEMS;
const NO_MAX = Number.MAX_SAFE_INTEGER;

const SCHEMA_V1_MESSAGE = 'O painel foi atualizado: recarregue a página';
export const NULL_BLOCK_MESSAGE =
  'Escolha um bloco para este lado ou transforme em linha única';

const isBlockType = (v: unknown): v is IPortalBlock['type'] =>
  (PORTAL_BLOCK_TYPES as readonly string[]).includes(v as string);

// A stored block the tolerant read can render. A list block with a missing or
// unknown source but with items is downgraded to manual instead of dropped.
function readableBlock(
  raw: unknown,
  anchors: ReadonlySet<string>,
  usedIds: Set<string>
): unknown {
  if (!isRecord(raw) || !isBlockType(raw.type)) return null;
  if (raw.type === 'map') return raw;
  if (raw.type === 'spotlight') return repairSpotlight(raw, anchors, usedIds);
  if (raw.type === 'online') return repairOnline(raw, anchors);
  if (
    isRecord(raw.source) &&
    (raw.source.mode === 'manual' || raw.source.mode === 'auto')
  ) {
    return raw;
  }
  return Array.isArray(raw.items) && raw.items.length > 0
    ? { ...raw, source: { mode: 'manual' } }
    : null;
}

/** `#id` of every block with a well-formed id (the valid link targets). */
export function collectBlockAnchors(rows: unknown): Set<string> {
  const anchors = new Set<string>();
  if (!Array.isArray(rows)) return anchors;
  for (const row of rows) {
    if (!isRecord(row) || !Array.isArray(row.blocks)) continue;
    for (const block of row.blocks) {
      if (
        isRecord(block) &&
        typeof block.id === 'string' &&
        PORTAL_BLOCK_ID.test(block.id)
      ) {
        anchors.add(`#${block.id}`);
      }
    }
  }
  return anchors;
}

// Every id the strict read counts as used outside the spotlight slides: nav,
// socials and the items of the other blocks. A repaired slide id must not
// match any of them, or the strict read of the home fails on a repeated id.
function collectForeignIds(
  root: Record<string, unknown>,
  rows: unknown[]
): Set<string> {
  const ids = new Set<string>();
  const add = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      if (isRecord(entry) && typeof entry.id === 'string') ids.add(entry.id);
    }
  };
  add(root.nav);
  add(root.socials);
  for (const row of rows) {
    if (!isRecord(row) || !Array.isArray(row.blocks)) continue;
    for (const block of row.blocks) {
      if (isRecord(block) && block.type !== 'spotlight') add(block.items);
    }
  }
  return ids;
}

// Tolerant read: unknown/empty blocks are dropped and rows closed up (a pair
// left with one block becomes single, a row left empty disappears).
function compactRows(rows: unknown, foreignIds: Set<string>): unknown {
  if (!Array.isArray(rows)) return rows;
  const anchors = collectBlockAnchors(rows);
  const out: unknown[] = [];
  rows.forEach((row, index) => {
    if (!isRecord(row) || !Array.isArray(row.blocks)) return;
    const blocks = row.blocks
      .map((block) => readableBlock(block, anchors, foreignIds))
      .filter((block) => block !== null)
      .slice(0, 2);
    if (blocks.length === 0) return;
    out.push({
      ...row,
      id:
        typeof row.id === 'string' && PORTAL_ROW_ID.test(row.id)
          ? row.id
          : `linha-${index + 1}`,
      kind: blocks.length === 2 ? 'pair' : 'single',
      blocks,
    });
  });
  return out;
}

type ItemReader<T> = (r: Reader, raw: unknown, at: string) => T;

const stepItem: ItemReader<IPortalStep> = (r, raw, at) => {
  const o =
    r.obj(
      raw,
      at,
      ['symbol', 'title', 'subtitle', 'copy', 'action', 'image'],
      ['id', 'focusY']
    ) ?? {};
  return {
    id: '',
    symbol: r.str(o.symbol, `${at}.symbol`, T.short),
    title: r.str(o.title, `${at}.title`, T.title),
    subtitle: r.str(o.subtitle, `${at}.subtitle`, T.subtitle),
    copy: r.str(o.copy, `${at}.copy`, T.copy, true),
    action: r.action(o.action, `${at}.action`),
    image: r.image(o.image, `${at}.image`, FALLBACK_ART.steps),
    ...(o.focusY !== undefined && {
      focusY: r.int(o.focusY, `${at}.focusY`, 100),
    }),
  };
};

const regionItem: ItemReader<IPortalRegion> = (r, raw, at) => {
  const o =
    r.obj(
      raw,
      at,
      ['symbol', 'title', 'subtitle', 'copy', 'image', 'tone'],
      ['id']
    ) ?? {};
  return {
    id: '',
    symbol: r.str(o.symbol, `${at}.symbol`, T.short),
    title: r.str(o.title, `${at}.title`, T.title),
    subtitle: r.str(o.subtitle, `${at}.subtitle`, T.subtitle),
    copy: r.str(o.copy, `${at}.copy`, T.copy, true),
    image: r.image(o.image, `${at}.image`, FALLBACK_ART.regions),
    tone: r.tone(o.tone, `${at}.tone`),
  };
};

const questItem: ItemReader<IPortalQuest> = (r, raw, at) => {
  const o =
    r.obj(
      raw,
      at,
      ['symbol', 'title', 'status', 'copy', 'preview', 'image'],
      ['id']
    ) ?? {};
  return {
    id: '',
    symbol: r.str(o.symbol, `${at}.symbol`, T.short),
    title: r.str(o.title, `${at}.title`, T.title),
    status: r.str(o.status, `${at}.status`, T.status),
    copy: r.str(o.copy, `${at}.copy`, T.copy, true),
    preview: r.str(o.preview, `${at}.preview`, T.preview),
    image: r.image(o.image, `${at}.image`, FALLBACK_ART.quests),
  };
};

const newsItem: ItemReader<IPortalNews> = (r, raw, at) => {
  const o = r.obj(raw, at, ['date', 'title', 'copy', 'image'], ['id']) ?? {};
  return {
    id: '',
    date: r.str(o.date, `${at}.date`, T.short),
    title: r.str(o.title, `${at}.title`, T.title),
    copy: r.str(o.copy, `${at}.copy`, T.copy, true),
    image: r.image(o.image, `${at}.image`, FALLBACK_ART.news),
  };
};

const eventItem: ItemReader<IPortalEvent> = (r, raw, at) => {
  const o =
    r.obj(
      raw,
      at,
      ['day', 'month', 'title', 'subtitle', 'copy', 'image'],
      ['id']
    ) ?? {};
  return {
    id: '',
    day: r.str(o.day, `${at}.day`, 8),
    month: r.str(o.month, `${at}.month`, 8),
    title: r.str(o.title, `${at}.title`, T.title),
    subtitle: r.str(o.subtitle, `${at}.subtitle`, T.subtitle),
    copy: r.str(o.copy, `${at}.copy`, T.copy, true),
    image: r.image(o.image, `${at}.image`, FALLBACK_ART.events),
  };
};

const characterItem: ItemReader<IPortalCharacter> = (r, raw, at) => {
  const o =
    r.obj(
      raw,
      at,
      ['symbol', 'title', 'role', 'copy', 'image'],
      ['id', 'tone', 'playerSlug']
    ) ?? {};
  return {
    id: '',
    symbol: r.str(o.symbol, `${at}.symbol`, T.short),
    title: r.str(o.title, `${at}.title`, T.title),
    role: r.str(o.role, `${at}.role`, T.subtitle),
    copy: r.str(o.copy, `${at}.copy`, T.copy, true),
    image: r.image(o.image, `${at}.image`, FALLBACK_ART.characters),
    ...(o.tone !== undefined && { tone: r.tone(o.tone, `${at}.tone`) }),
    ...(o.playerSlug !== undefined && {
      playerSlug: r.str(o.playerSlug, `${at}.playerSlug`, 80),
    }),
  };
};

const topicItem: ItemReader<IPortalTopic> = (r, raw, at) => {
  const o =
    r.obj(
      raw,
      at,
      [
        'icon',
        'category',
        'label',
        'title',
        'author',
        'copy',
        'replies',
        'views',
        'lastPoster',
        'lastWhen',
      ],
      ['id', 'forumTopicId', 'href']
    ) ?? {};
  return {
    id: '',
    icon: r.str(o.icon, `${at}.icon`, T.short),
    category: r.str(o.category, `${at}.category`, T.label),
    label: r.str(o.label, `${at}.label`, T.label),
    title: r.str(o.title, `${at}.title`, T.title),
    author: r.str(o.author, `${at}.author`, T.short * 2),
    copy: r.str(o.copy, `${at}.copy`, T.copy, true),
    replies: r.int(o.replies, `${at}.replies`, 1_000_000_000),
    views: r.int(o.views, `${at}.views`, 1_000_000_000),
    lastPoster: r.str(o.lastPoster, `${at}.lastPoster`, T.short * 2),
    lastWhen: r.str(o.lastWhen, `${at}.lastWhen`, T.short),
    ...(o.forumTopicId !== undefined && {
      forumTopicId: r.int(o.forumTopicId, `${at}.forumTopicId`, 1e9),
    }),
    ...(o.href !== undefined && {
      href: r.nullableHref(o.href, `${at}.href`),
    }),
  };
};

function heading(r: Reader, raw: unknown, at: string): IPortalHeading {
  const o = r.obj(raw, at, ['icon', 'title', 'action', 'indexTitle']) ?? {};
  // Empty text = no "Ver todas" button (the panel's switch writes it).
  const noButton = typeof o.action === 'string' && o.action.trim() === '';
  return {
    icon: r.str(o.icon, `${at}.icon`, T.short),
    title: r.str(o.title, `${at}.title`, T.title),
    action: noButton ? '' : r.str(o.action, `${at}.action`, T.label),
    // The index window only exists with the button, so it is only required then.
    indexTitle:
      noButton && typeof o.indexTitle === 'string' && o.indexTitle.trim() === ''
        ? ''
        : r.str(o.indexTitle, `${at}.indexTitle`, T.title),
  };
}

function items<T extends { id: string }>(
  r: Reader,
  raw: unknown,
  at: string,
  prefix: string,
  read: ItemReader<T>
): T[] {
  const path = `${at}.items`;
  return r.withIds(
    r.list(raw, path, ITEMS.min, ITEMS.max, (item, itemAt) =>
      read(r, item, itemAt)
    ),
    raw,
    path,
    prefix
  );
}

// A block id is also its DOM id and anchor: it must not collide with a menu
// dialog key, with an id the page already uses, or with another block.
function blockId(
  r: Reader,
  v: unknown,
  at: string,
  blockIds: Set<string>,
  sections: Record<string, IPortalSection>
): string {
  const path = `${at}.id`;
  if (typeof v !== 'string' || !PORTAL_BLOCK_ID.test(v)) {
    r.fail(path, 'Identificador inválido (use a-z, 0-9 e hífen, até 32).');
    return '';
  }
  if (blockIds.has(v)) r.fail(path, 'Identificador repetido.');
  else if (Object.hasOwn(sections, v)) {
    r.fail(path, 'Esse identificador já é de um diálogo do menu.');
  } else if (
    (PORTAL_RESERVED_IDS as readonly string[]).includes(v) ||
    v.endsWith('-titulo')
  ) {
    r.fail(path, 'Identificador reservado.');
  }
  blockIds.add(v);
  return v;
}

const AUTO_TYPES = ['quests', 'news'];

// `source` of a list block. Strict: any problem is reported. Tolerant (public
// page): anything wrong becomes manual WITHOUT reporting, because one error
// would send the whole home back to the built-in content.
function readSource(
  r: Reader,
  raw: unknown,
  at: string,
  type: string
): IPortalBlockSource {
  const manual = { mode: 'manual' } as const;
  const sub = new Reader(false);
  const source = readAutoSource(sub, raw, at, type);
  if (sub.errors.length === 0) return source;
  if (r.lenient) return manual;
  for (const e of sub.errors) r.fail(e.path, e.message);
  return manual;
}

// feed / limit / exclude, shared by the automatic list sources and the
// spotlight "recent" column. null = the feed is unusable here (reported).
function readFeedFields(
  r: Reader,
  o: Record<string, unknown>,
  at: string,
  type: string
): { feed: PortalFeedKey; limit: number; exclude: number[] } | null {
  if (!isPortalFeedKey(o.feed)) {
    r.fail(`${at}.feed`, 'Fonte desconhecida.');
    return null;
  }
  const feed = o.feed;
  if (!(PORTAL_FEEDS[feed].blockTypes as readonly string[]).includes(type)) {
    r.fail(`${at}.feed`, 'Essa fonte não serve a este bloco.');
    return null;
  }
  const L = PORTAL_FEED_LIMITS;
  const limit = readFeedCount(r, o.limit, `${at}.limit`);
  const exclude: number[] = [];
  if (!Array.isArray(o.exclude) || o.exclude.length > L.exclude.max) {
    r.fail(`${at}.exclude`, `Precisa ser uma lista de até ${L.exclude.max}.`);
  } else {
    for (const id of o.exclude) {
      if (
        typeof id !== 'number' ||
        !Number.isInteger(id) ||
        id < 1 ||
        id > 1e9
      ) {
        r.fail(`${at}.exclude`, 'Id de tópico inválido.');
      } else if (exclude.includes(id)) {
        r.fail(`${at}.exclude`, 'Id de tópico repetido.');
      } else exclude.push(id);
    }
  }
  return { feed, limit, exclude };
}

// A row count of a feed block: an integer from 1 to 20.
function readFeedCount(r: Reader, v: unknown, path: string): number {
  const L = PORTAL_FEED_LIMITS.limit;
  const n = r.int(v, path, L.max);
  if (n < L.min) {
    r.fail(path, `Precisa ser de ${L.min} a ${L.max}.`);
  }
  return n;
}

function readAutoSource(
  r: Reader,
  raw: unknown,
  at: string,
  type: string
): IPortalBlockSource {
  const mode = isRecord(raw) ? raw.mode : undefined;
  if (mode === 'manual') {
    r.obj(raw, at, ['mode']);
    return { mode: 'manual' };
  }
  if (mode !== 'auto') {
    r.fail(`${at}.mode`, 'Use "manual" ou "auto".');
    return { mode: 'manual' };
  }
  const o =
    r.obj(
      raw,
      at,
      ['mode', 'feed', 'limit', 'exclude'],
      ['images', 'symbol']
    ) ?? {};
  const fallback = { mode: 'manual' } as const;
  if (!AUTO_TYPES.includes(type)) {
    r.fail(`${at}.mode`, 'Este bloco só aceita itens manuais.');
    return fallback;
  }
  const fields = readFeedFields(r, o, at, type);
  if (!fields) return fallback;
  const { feed, limit, exclude } = fields;
  const L = PORTAL_FEED_LIMITS;
  let images: string[] | undefined;
  if (o.images !== undefined) {
    images = r.list(o.images, `${at}.images`, 0, L.images.max, (img, p) => {
      const value = typeof img === 'string' ? img.trim() : img;
      if (!isPortalImage(value)) {
        r.fail(p, 'Imagem inválida: use uma arte do portal ou um envio.');
        return '';
      }
      return value;
    });
  }
  let symbol: string | undefined;
  if (o.symbol !== undefined) {
    if (type !== 'quests') r.fail(`${at}.symbol`, 'Só vale para aventuras.');
    symbol = r.str(o.symbol, `${at}.symbol`, T.short);
  }
  return {
    mode: 'auto',
    feed,
    limit,
    exclude,
    ...(images !== undefined && { images }),
    ...(symbol !== undefined && { symbol }),
  };
}

// Optional `shortcuts` of a quests block: a closed list, unique. Tolerant
// reads silently drop what is not known.
function readShortcuts(
  r: Reader,
  raw: unknown,
  at: string
): PortalShortcut[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    if (!r.lenient) r.fail(at, 'Precisa ser uma lista.');
    return undefined;
  }
  const out: PortalShortcut[] = [];
  for (const v of raw) {
    if (!isPortalShortcut(v)) {
      if (!r.lenient) r.fail(at, 'Atalho desconhecido.');
    } else if (out.includes(v)) {
      if (!r.lenient) r.fail(at, 'Atalho repetido.');
    } else out.push(v);
  }
  if (out.length > PORTAL_SHORTCUT_KEYS.length)
    out.length = PORTAL_SHORTCUT_KEYS.length;
  return out;
}

// ── Spotlight ("Mesa da trama") ───────────────────────────────────

const SPOTLIGHT_KEYS = ['id', 'type', 'plot', 'recent', 'ads', 'items'];

// A text of a spotlight part. A hidden part keeps what was written, so its
// texts may be empty (everything else is still checked).
function partText(
  r: Reader,
  v: unknown,
  path: string,
  max: number,
  show: boolean,
  multiline = false
): string {
  if (!show && typeof v === 'string' && v.trim() === '') return '';
  return r.str(v, path, max, multiline);
}

function showFlag(r: Reader, v: unknown, path: string): boolean {
  if (typeof v === 'boolean') return v;
  r.fail(path, 'Precisa ser verdadeiro ou falso.');
  return false;
}

const slideItem: ItemReader<IPortalSpotlightSlide> = (r, raw, at) => {
  const o = r.obj(raw, at, ['image', 'alt', 'href'], ['id']) ?? {};
  // `alt` may be empty (a decorative poster).
  const alt =
    typeof o.alt === 'string' && o.alt.trim() === ''
      ? ''
      : r.str(o.alt, `${at}.alt`, T.label);
  return {
    id: '',
    image: r.image(o.image, `${at}.image`, FALLBACK_ART.quests),
    alt,
    href: r.nullableHref(o.href, `${at}.href`),
  };
};

function readSpotlight(
  r: Reader,
  raw: Record<string, unknown>,
  at: string,
  id: string
): IPortalSpotlightBlock {
  const o = r.obj(raw, at, SPOTLIGHT_KEYS) ?? {};

  const p =
    r.obj(
      o.plot,
      `${at}.plot`,
      ['show', 'label', 'title', 'text'],
      ['tagline', 'image']
    ) ?? {};
  const plotShow = showFlag(r, p.show, `${at}.plot.show`);
  // '' = cleared in the editor; stored as absent.
  const tagline =
    typeof p.tagline === 'string' && p.tagline.trim() === ''
      ? undefined
      : p.tagline;
  const plotImage =
    typeof p.image === 'string' && p.image.trim() === '' ? undefined : p.image;
  const plot: IPortalSpotlightBlock['plot'] = {
    show: plotShow,
    label: partText(r, p.label, `${at}.plot.label`, T.label, plotShow),
    title: partText(r, p.title, `${at}.plot.title`, T.title, plotShow),
    text: partText(r, p.text, `${at}.plot.text`, T.plot, plotShow, true),
    ...(tagline !== undefined && {
      tagline: r.str(tagline, `${at}.plot.tagline`, T.heroLine),
    }),
    ...(plotImage !== undefined && {
      image: r.image(plotImage, `${at}.plot.image`, FALLBACK_ART.quests),
    }),
  };

  // `posts` is not allowed here: it is derived, never stored.
  const q =
    r.obj(
      o.recent,
      `${at}.recent`,
      ['show', 'label', 'feed', 'limit', 'exclude'],
      ['pairLimit', 'shortcuts']
    ) ?? {};
  const recentShow = showFlag(r, q.show, `${at}.recent.show`);
  const fields = readFeedFields(r, q, `${at}.recent`, 'spotlight');
  const recent: IPortalSpotlightBlock['recent'] = {
    show: recentShow,
    label: partText(r, q.label, `${at}.recent.label`, T.label, recentShow),
    feed: fields?.feed ?? 'recentes',
    limit: fields?.limit ?? PORTAL_SPOTLIGHT.recentDefault,
    exclude: fields?.exclude ?? [],
    ...(q.pairLimit !== undefined && {
      pairLimit: readFeedCount(r, q.pairLimit, `${at}.recent.pairLimit`),
    }),
    ...(q.shortcuts !== undefined && {
      shortcuts: readShortcuts(r, q.shortcuts, `${at}.recent.shortcuts`),
    }),
  };

  // `autoplay` was removed (rotation follows prefers-reduced-motion); it is
  // still accepted, and dropped, so older drafts keep loading.
  const a = r.obj(o.ads, `${at}.ads`, ['show', 'label', 'autoplay']) ?? {};
  const adsShow = showFlag(r, a.show, `${at}.ads.show`);
  const ads = {
    show: adsShow,
    label: partText(r, a.label, `${at}.ads.label`, T.label, adsShow),
  };

  const slides = r.withIds(
    r.list(o.items, `${at}.items`, 0, PORTAL_SPOTLIGHT.slides.max, (s, sAt) =>
      slideItem(r, s, sAt)
    ),
    o.items,
    `${at}.items`,
    'slide'
  );
  if (adsShow && slides.length === 0) {
    r.fail(`${at}.items`, 'Com os anúncios ligados, precisa de ao menos 1.');
  }
  if (!plotShow && !recentShow && !adsShow) {
    r.fail(at, 'Deixe ao menos uma parte ligada.');
  }
  return { id, type: 'spotlight', plot, recent, ads, items: slides };
}

const cleanText = (v: unknown, max: number, multiline = false) => {
  if (typeof v !== 'string') return '';
  const strip = multiline
    ? /[\u0000-\u0009\u000b-\u001f\u007f]/g
    : /[\u0000-\u001f\u007f]/g;
  return v.replace(strip, ' ').trim().slice(0, max).trim();
};

/**
 * Tolerant read of a stored spotlight: repairs what is wrong instead of
 * reporting it (one error would send the whole public home back to the
 * built-in content). A bad `recent` or `ads` is switched off, a slide with a
 * bad image is dropped, derived `posts` are stripped. null when nothing is
 * left to show. Slide ids are unique in the whole content (`usedIds` is shared
 * by every block): a repeated one gets a fresh `slide-*` id. The result is
 * checked by the strict reader, so the main read can never fail on it.
 */
function repairSpotlight(
  raw: Record<string, unknown>,
  anchors: ReadonlySet<string>,
  usedIds: Set<string>
): IPortalSpotlightBlock | null {
  const rec = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
  const p = rec(raw.plot);
  const plot: IPortalSpotlightBlock['plot'] = {
    show: p.show === true,
    label: cleanText(p.label, T.label),
    title: cleanText(p.title, T.title),
    text: cleanText(p.text, T.plot, true),
  };
  const tagline = cleanText(p.tagline, T.heroLine);
  if (tagline) plot.tagline = tagline;
  const image = typeof p.image === 'string' ? p.image.trim() : '';
  if (isPortalImage(image)) plot.image = image;
  if (!plot.label || !plot.title || !plot.text) plot.show = false;

  const q = rec(raw.recent);
  const feedCheck = new Reader(false);
  const fields = readFeedFields(feedCheck, q, 'recent', 'spotlight');
  const recent: IPortalSpotlightBlock['recent'] = {
    show: q.show === true && fields !== null && feedCheck.errors.length === 0,
    label: cleanText(q.label, T.label),
    feed: fields?.feed ?? 'recentes',
    limit: PORTAL_SPOTLIGHT.recentDefault,
    exclude: [],
  };
  if (fields && feedCheck.errors.length === 0) {
    recent.limit = fields.limit;
    recent.exclude = fields.exclude;
  }
  if (!recent.label) recent.show = false;
  const pair = new Reader(false);
  const pairLimit =
    q.pairLimit === undefined ? 0 : readFeedCount(pair, q.pairLimit, 'x');
  if (q.pairLimit !== undefined && pair.errors.length === 0) {
    recent.pairLimit = pairLimit;
  }
  const shortcuts = readShortcuts(new Reader(true), q.shortcuts, 'x');
  if (shortcuts !== undefined) recent.shortcuts = shortcuts;

  const items: IPortalSpotlightSlide[] = [];
  for (const item of Array.isArray(raw.items) ? raw.items : []) {
    if (items.length >= PORTAL_SPOTLIGHT.slides.max) break;
    const s = rec(item);
    const img = typeof s.image === 'string' ? s.image.trim() : '';
    if (!isPortalImage(img)) continue;
    const given = typeof s.id === 'string' ? s.id : '';
    let slideId = given;
    if (!ITEM_ID.test(given) || usedIds.has(given)) {
      do {
        slideId = `slide-${Math.random().toString(36).slice(2, 10)}`;
      } while (usedIds.has(slideId));
    }
    usedIds.add(slideId);
    const href =
      typeof s.href === 'string'
        ? normalizePortalHref(s.href.trim(), { anchors })
        : null;
    items.push({
      id: slideId,
      image: img,
      alt: cleanText(s.alt, T.label),
      href,
    });
  }
  const a = rec(raw.ads);
  const ads = {
    show: a.show === true && items.length > 0,
    label: cleanText(a.label, T.label),
  };
  if (!ads.label) ads.show = false;

  if (!plot.show && !recent.show && !ads.show) return null;
  const block: IPortalSpotlightBlock = {
    id: typeof raw.id === 'string' ? raw.id : '',
    type: 'spotlight',
    plot,
    recent,
    ads,
    items,
  };
  // Safety net: whatever is still wrong, the block is dropped, not reported.
  const check = new Reader(false, anchors);
  readSpotlight(check, block as unknown as Record<string, unknown>, 'x', '');
  return check.errors.length === 0 ? block : null;
}

// ── Online ("Quem está no fórum") ─────────────────────────────────

const ONLINE_KEYS = ['id', 'type', 'heading', 'show', 'limit'];
const ONLINE_SHOW_KEYS = ['now', 'last24h', 'record', 'totals'] as const;

// `snapshot` is not allowed here: it is derived, never stored.
function readOnline(
  r: Reader,
  raw: Record<string, unknown>,
  at: string,
  id: string
): IPortalOnlineBlock {
  const o = r.obj(raw, at, ONLINE_KEYS) ?? {};
  const s = r.obj(o.show, `${at}.show`, [...ONLINE_SHOW_KEYS]) ?? {};
  const L = PORTAL_ONLINE.limit;
  const limit = r.int(o.limit, `${at}.limit`, L.max);
  if (limit < L.min)
    r.fail(`${at}.limit`, `Precisa ser de ${L.min} a ${L.max}.`);
  return {
    id,
    type: 'online',
    heading: heading(r, o.heading, `${at}.heading`),
    show: {
      now: showFlag(r, s.now, `${at}.show.now`),
      last24h: showFlag(r, s.last24h, `${at}.show.last24h`),
      record: showFlag(r, s.record, `${at}.show.record`),
      totals: showFlag(r, s.totals, `${at}.show.totals`),
    },
    limit,
  };
}

/**
 * Tolerant read of a stored online block: repairs what is wrong instead of
 * reporting it (one error would send the whole public home back to the
 * built-in content). A switch that is not a boolean turns on, a limit outside
 * 1..50 is clamped (default when it is not a number), the heading falls back
 * to the default title, derived `snapshot` is stripped. The result is checked
 * by the strict reader; the block is dropped only if that still fails (a bad
 * id), never reported.
 */
function repairOnline(
  raw: Record<string, unknown>,
  anchors: ReadonlySet<string>
): IPortalOnlineBlock | null {
  const rec = (v: unknown): Record<string, unknown> => (isRecord(v) ? v : {});
  const h = rec(raw.heading);
  const s = rec(raw.show);
  const L = PORTAL_ONLINE.limit;
  const limit =
    typeof raw.limit === 'number' && Number.isFinite(raw.limit)
      ? Math.min(L.max, Math.max(L.min, Math.round(raw.limit)))
      : L.default;
  const title = cleanText(h.title, T.title) || 'Quem está no fórum';
  const block: IPortalOnlineBlock = {
    id: typeof raw.id === 'string' ? raw.id : '',
    type: 'online',
    // No "Ver todas" button: the block has no index window.
    heading: {
      icon: cleanText(h.icon, T.short) || '◈',
      title,
      action: '',
      indexTitle: '',
    },
    show: {
      now: s.now !== false,
      last24h: s.last24h !== false,
      record: s.record !== false,
      totals: s.totals !== false,
    },
    limit,
  };
  const check = new Reader(false, anchors);
  readOnline(check, block as unknown as Record<string, unknown>, 'x', '');
  return check.errors.length === 0 ? block : null;
}

function readBlock(
  r: Reader,
  raw: unknown,
  at: string,
  blockIds: Set<string>,
  sections: Record<string, IPortalSection>
): IPortalBlock | null {
  if (!isRecord(raw)) {
    r.fail(at, 'Precisa ser um objeto.');
    return null;
  }
  const type = raw.type;
  if (!isBlockType(type)) {
    r.fail(`${at}.type`, 'Tipo de bloco inválido.');
    return null;
  }
  const id = blockId(r, raw.id, at, blockIds, sections);

  if (type === 'map') {
    const o =
      r.obj(raw, at, [
        'id',
        'type',
        'image',
        'eyebrow',
        'title',
        'items',
        'action',
      ]) ?? {};
    return {
      id,
      type,
      image: r.image(o.image, `${at}.image`, FALLBACK_ART.map),
      eyebrow: r.str(o.eyebrow, `${at}.eyebrow`, T.short * 2),
      title: r.str(o.title, `${at}.title`, T.title),
      items: r.strings(
        o.items,
        `${at}.items`,
        MIN.mapItems,
        MAX.mapItems,
        T.label
      ),
      action: r.action(o.action, `${at}.action`),
    };
  }

  if (type === 'spotlight') return readSpotlight(r, raw, at, id);
  if (type === 'online') return readOnline(r, raw, at, id);

  const extra =
    type === 'steps' || type === 'regions'
      ? ['title', 'label']
      : type === 'characters'
        ? ['heading', 'label']
        : ['heading'];
  const o =
    r.obj(
      raw,
      at,
      ['id', 'type', 'source', 'items', ...extra],
      type === 'quests' ? ['shortcuts'] : []
    ) ?? {};
  const base = { id, source: readSource(r, o.source, `${at}.source`, type) };
  switch (type) {
    case 'steps':
      return {
        ...base,
        type,
        title: r.str(o.title, `${at}.title`, T.title),
        label: r.str(o.label, `${at}.label`, T.label),
        items: items(r, o.items, at, 'step', stepItem),
      };
    case 'regions':
      return {
        ...base,
        type,
        title: r.str(o.title, `${at}.title`, T.title),
        label: r.str(o.label, `${at}.label`, T.label),
        items: items(r, o.items, at, 'region', regionItem),
      };
    case 'quests':
      return {
        ...base,
        type,
        heading: heading(r, o.heading, `${at}.heading`),
        ...(o.shortcuts !== undefined && {
          shortcuts: readShortcuts(r, o.shortcuts, `${at}.shortcuts`),
        }),
        items: items(r, o.items, at, 'quest', questItem),
      };
    case 'news':
      return {
        ...base,
        type,
        heading: heading(r, o.heading, `${at}.heading`),
        items: items(r, o.items, at, 'news', newsItem),
      };
    case 'events':
      return {
        ...base,
        type,
        heading: heading(r, o.heading, `${at}.heading`),
        items: items(r, o.items, at, 'event', eventItem),
      };
    case 'topics':
      return {
        ...base,
        type,
        heading: heading(r, o.heading, `${at}.heading`),
        items: items(r, o.items, at, 'topic', topicItem),
      };
    case 'characters':
      return {
        ...base,
        type,
        heading: heading(r, o.heading, `${at}.heading`),
        label: r.str(o.label, `${at}.label`, T.label),
        items: items(r, o.items, at, 'char', characterItem),
      };
  }
}

function build(raw: unknown, r: Reader): IPortalContent | null {
  // A v1 body (an old panel) gets only this error, not one per unknown field.
  if (isRecord(raw) && raw.schemaVersion === 1) {
    r.fail('schemaVersion', SCHEMA_V1_MESSAGE);
    return null;
  }
  const root = r.obj(raw, '', [
    'schemaVersion',
    'logo',
    'eyebrow',
    'hero',
    'nav',
    'sections',
    'rows',
    'footer',
    'socials',
  ]);
  if (!root) return null;

  if (root.schemaVersion === 1) {
    r.fail('schemaVersion', SCHEMA_V1_MESSAGE);
    return null;
  }
  if (root.schemaVersion !== 2) {
    r.fail('schemaVersion', 'Versão de conteúdo desconhecida.');
  }

  const heroRaw = r.obj(root.hero, 'hero', ['image', 'label', 'lines']) ?? {};

  // sections first: nav[].section must point to one of them, and block ids
  // may not collide with their keys.
  const sections: Record<string, IPortalSection> = {};
  const sectionsRaw = root.sections;
  if (!isRecord(sectionsRaw)) {
    r.fail('sections', 'Precisa ser um objeto.');
  } else {
    const keys = Object.keys(sectionsRaw);
    if (keys.length > MAX.sections) {
      r.fail('sections', `Passa de ${MAX.sections} itens.`);
    } else {
      for (const key of keys) {
        const path = `sections.${key}`;
        if (!SECTION_KEY.test(key)) {
          r.fail(path, 'Chave inválida (use a-z, 0-9 e hífen, até 32).');
          continue;
        }
        const o = r.obj(sectionsRaw[key], path, ['title', 'copy', 'action']);
        if (!o) continue;
        sections[key] = {
          title: r.str(o.title, `${path}.title`, T.title),
          copy: r.str(o.copy, `${path}.copy`, T.copy, true),
          action: r.action(o.action, `${path}.action`),
        };
      }
    }
  }

  const nav = r.withIds(
    r.list(root.nav, 'nav', MIN.nav, MAX.nav, (raw, at) => {
      const o =
        r.obj(
          raw,
          at,
          ['label', 'icon'],
          ['id', 'href', 'section', 'viewer', 'newTab']
        ) ?? {};
      const newTab =
        o.newTab === undefined
          ? undefined
          : showFlag(r, o.newTab, `${at}.newTab`);
      let section: string | undefined;
      if (o.section !== undefined) {
        section = r.str(o.section, `${at}.section`, 32);
        if (!Object.hasOwn(sections, section)) {
          r.fail(`${at}.section`, 'Seção inexistente.');
        }
      }
      let viewer: PortalViewer | undefined;
      if (o.viewer !== undefined) {
        if (!isPortalViewer(o.viewer)) {
          r.fail(`${at}.viewer`, 'Visualizador inexistente.');
        } else if (section !== undefined) {
          r.fail(`${at}.viewer`, 'Escolha um diálogo ou um visualizador.');
        } else {
          viewer = o.viewer;
        }
      }
      return {
        id: '',
        label: r.str(o.label, `${at}.label`, T.short),
        // A viewer item never navigates: whatever link it had is dropped.
        href:
          viewer !== undefined
            ? ''
            : r.href(o.href, `${at}.href`, section !== undefined),
        icon: r.str(o.icon, `${at}.icon`, T.short),
        ...(section !== undefined && { section }),
        ...(viewer !== undefined && { viewer }),
        ...(newTab !== undefined && viewer === undefined && { newTab }),
      };
    }),
    root.nav,
    'nav',
    'nav'
  );

  const blockIds = new Set<string>();
  const rowIds = new Set<string>();
  const rows = r.list<IPortalRow>(
    root.rows,
    'rows',
    PORTAL_ROWS_MIN,
    NO_MAX,
    (rowRaw, at) => {
      // Past the error cap nothing more is reported: stop doing the work.
      if (r.errors.length >= MAX_ERRORS) {
        return { id: '', kind: 'single', blocks: [] };
      }
      const o = r.obj(rowRaw, at, ['id', 'kind', 'blocks']) ?? {};
      let id = '';
      if (typeof o.id !== 'string' || !PORTAL_ROW_ID.test(o.id)) {
        r.fail(`${at}.id`, 'Identificador inválido.');
      } else {
        id = o.id;
        if (rowIds.has(id)) r.fail(`${at}.id`, 'Identificador repetido.');
        rowIds.add(id);
      }
      const kind = o.kind === 'pair' ? 'pair' : 'single';
      if (o.kind !== 'single' && o.kind !== 'pair') {
        r.fail(`${at}.kind`, 'Use "single" ou "pair".');
      }
      const blocks: IPortalBlock[] = [];
      if (!Array.isArray(o.blocks)) {
        r.fail(`${at}.blocks`, 'Precisa ser uma lista.');
      } else {
        if (o.blocks.length !== (kind === 'pair' ? 2 : 1)) {
          r.fail(
            `${at}.blocks`,
            kind === 'pair'
              ? 'Uma linha dupla tem 2 blocos.'
              : 'Uma linha única tem 1 bloco.'
          );
        }
        o.blocks.forEach((blockRaw, index) => {
          const blockAt = `${at}.blocks[${index}]`;
          if (blockRaw === null) {
            r.fail(blockAt, NULL_BLOCK_MESSAGE);
            return;
          }
          const block = readBlock(r, blockRaw, blockAt, blockIds, sections);
          if (block) blocks.push(block);
        });
      }
      return { id, kind, blocks };
    }
  );

  const footerRaw =
    r.obj(root.footer, 'footer', ['image', 'quote', 'communityTitle']) ?? {};

  const socials = r.withIds(
    r.list(root.socials, 'socials', 0, MAX.socials, (raw, at) => {
      const o = r.obj(raw, at, ['name', 'icon', 'href'], ['id']) ?? {};
      return {
        id: '',
        name: r.str(o.name, `${at}.name`, T.short),
        icon: r.str(o.icon, `${at}.icon`, T.short),
        href: r.nullableHref(o.href, `${at}.href`),
      };
    }),
    root.socials,
    'socials',
    'social'
  );

  return {
    schemaVersion: 2,
    logo: r.image(root.logo, 'logo', FALLBACK_ART.logo),
    eyebrow: r.str(root.eyebrow, 'eyebrow', T.short * 2),
    hero: {
      image: r.image(heroRaw.image, 'hero.image', FALLBACK_ART.hero),
      label: r.str(heroRaw.label, 'hero.label', T.label),
      lines: r.strings(
        heroRaw.lines,
        'hero.lines',
        MIN.heroLines,
        MAX.heroLines,
        T.heroLine
      ),
    },
    nav,
    sections,
    rows,
    footer: {
      image: r.image(footerRaw.image, 'footer.image', FALLBACK_ART.footer),
      quote: r.strings(
        footerRaw.quote,
        'footer.quote',
        MIN.footerQuote,
        MAX.footerQuote,
        T.heroLine
      ),
      communityTitle: r.str(
        footerRaw.communityTitle,
        'footer.communityTitle',
        T.title
      ),
    },
    socials,
  };
}

/**
 * Strict gate for everything that is written (draft, publish, restore).
 * Accepts only schemaVersion 2: a v1 body (an old panel) is refused with a
 * "reload" message; callers that hold stored v1 data run upgradePortalContent
 * first.
 */
export function validatePortalContent(raw: unknown): PortalValidation {
  const size = measurePortalJson(raw);
  if (size === null) {
    return { ok: false, errors: [{ path: '', message: 'Conteúdo inválido.' }] };
  }
  if (size > PORTAL_JSON_MAX) {
    return {
      ok: false,
      errors: [{ path: '', message: portalSizeMessage(size) }],
    };
  }
  const anchors = collectBlockAnchors(
    isRecord(raw) ? (raw as Record<string, unknown>).rows : undefined
  );
  const r = new Reader(false, anchors);
  const content = build(raw, r);
  if (!content || r.errors.length > 0) {
    return { ok: false, errors: r.errors };
  }
  return { ok: true, content };
}

/**
 * Tolerant read for the public page: v1 content is upgraded, unknown blocks
 * are dropped (rows closed up), an invalid href (including an anchor to a
 * removed block) becomes "not registered" and an invalid image becomes
 * equivalent art. If the structure does not close, or no row is left, the
 * built-in content is served.
 */
export function sanitizePortalContent(raw: unknown): IPortalContent {
  try {
    const upgraded = upgradePortalContent(raw);
    if (!isRecord(upgraded)) return PORTAL_CONTENT;
    const foreignIds = collectForeignIds(
      upgraded,
      Array.isArray(upgraded.rows) ? upgraded.rows : []
    );
    const rows = compactRows(upgraded.rows, foreignIds);
    if (!Array.isArray(rows) || rows.length === 0) return PORTAL_CONTENT;
    const compact = { ...upgraded, rows };
    const r = new Reader(true, collectBlockAnchors(rows));
    const content = build(compact, r);
    if (content && r.errors.length === 0) return content;
  } catch {
    // fall through to the built-in content
  }
  return PORTAL_CONTENT;
}
