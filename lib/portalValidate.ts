import type {
  IPortalAction,
  IPortalContent,
  IPortalHeading,
  IPortalLayoutBlock,
  IPortalSection,
  PortalBlockType,
  PortalIndexKey,
  PortalTone,
} from '../db/portal/portal';
import { isUploadedImageUrl } from './imageUrl';
import { PORTAL_CONTENT } from './portalContent';
import {
  PORTAL_ANCHORS,
  PORTAL_ART_FILES,
  PORTAL_BLOCK_TYPES,
  PORTAL_INDEX_KEYS,
  PORTAL_JSON_MAX,
  PORTAL_LIST_MAX,
  PORTAL_LIST_MIN,
  PORTAL_TEXT,
  PORTAL_TONES,
} from './portalLimits';

export interface IPortalError {
  path: string;
  message: string;
}

export type PortalValidation =
  { ok: true; content: IPortalContent } | { ok: false; errors: IPortalError[] };

// Key of a menu dialog (`sections`); the editor validates with the same regex.
export const SECTION_KEY = /^[a-z0-9-]{1,32}$/;
const ITEM_ID = /^[a-z0-9-]{1,64}$/;
const HREF_FORBIDDEN = /[\u0000- \u007f-\u009f\\]/;
// Control characters other than \n (kept only in long copy).
const TEXT_CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f]/;
const HASH_NAME = /^#[a-z0-9-]{1,32}$/;

/**
 * The only hrefs the portal accepts: `#anchor` of the page, `/forum-path`,
 * `https://…`. Everything else (javascript:, data:, http:, //host, /\host…) is
 * refused. Returns the value or null. `anyHash` also lets `#section` through
 * (nav items that open a dialog).
 */
export function normalizePortalHref(
  value: unknown,
  { anyHash = false }: { anyHash?: boolean } = {}
): string | null {
  if (typeof value !== 'string') return null;
  if (value.length === 0 || HREF_FORBIDDEN.test(value)) return null;
  if (value.startsWith('#')) {
    if ((PORTAL_ANCHORS as readonly string[]).includes(value)) return value;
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

class Reader {
  errors: IPortalError[] = [];
  constructor(private lenient: boolean) {}

  fail(path: string, message: string) {
    this.errors.push({ path, message });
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
    const ok = normalizePortalHref(typeof v === 'string' ? v.trim() : v, {
      anyHash,
    });
    if (ok !== null) return ok;
    if (!this.lenient) this.fail(path, 'Link inválido.');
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
  // generated, duplicates fail.
  withIds<T extends { id: string }>(
    items: T[],
    raws: unknown,
    path: string,
    prefix: string
  ): T[] {
    const rawList = Array.isArray(raws) ? raws : [];
    const seen = new Set<string>();
    items.forEach((item, index) => {
      const raw = rawList[index];
      const given = isRecord(raw) ? raw.id : undefined;
      if (given === undefined) return;
      if (typeof given !== 'string' || !ITEM_ID.test(given)) {
        this.fail(`${path}[${index}].id`, 'Identificador inválido.');
        return;
      }
      if (seen.has(given)) {
        this.fail(`${path}[${index}].id`, 'Identificador repetido.');
      }
      seen.add(given);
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
      } while (seen.has(id));
      seen.add(id);
      return { ...item, id };
    });
  }
}

const T = PORTAL_TEXT;
const MAX = PORTAL_LIST_MAX;
const MIN = PORTAL_LIST_MIN;

function build(raw: unknown, r: Reader): IPortalContent | null {
  const root = r.obj(
    raw,
    '',
    [
      'schemaVersion',
      'logo',
      'eyebrow',
      'hero',
      'journeyTitle',
      'worldTitle',
      'labels',
      'nav',
      'sections',
      'headings',
      'steps',
      'regions',
      'quests',
      'news',
      'events',
      'characters',
      'topics',
      'map',
      'footer',
      'socials',
      'layout',
    ],
    ['feeds']
  );
  if (!root) return null;

  if (root.schemaVersion !== 1) {
    r.fail('schemaVersion', 'Versão de conteúdo desconhecida.');
  }

  const heroRaw = r.obj(root.hero, 'hero', ['image', 'label', 'lines']) ?? {};
  const labelsRaw =
    r.obj(root.labels, 'labels', ['steps', 'regions', 'characters']) ?? {};

  // sections first: nav[].section must point to one of them.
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

  const headingsRaw =
    r.obj(root.headings, 'headings', [...PORTAL_INDEX_KEYS]) ?? {};
  const headings = {} as Record<PortalIndexKey, IPortalHeading>;
  for (const key of PORTAL_INDEX_KEYS) {
    const path = `headings.${key}`;
    const o =
      r.obj(headingsRaw[key], path, [
        'icon',
        'title',
        'action',
        'indexTitle',
      ]) ?? {};
    headings[key] = {
      icon: r.str(o.icon, `${path}.icon`, T.short),
      title: r.str(o.title, `${path}.title`, T.title),
      action: r.str(o.action, `${path}.action`, T.label),
      indexTitle: r.str(o.indexTitle, `${path}.indexTitle`, T.title),
    };
  }

  const nav = r.withIds(
    r.list(root.nav, 'nav', MIN.nav, MAX.nav, (raw, at) => {
      const o =
        r.obj(raw, at, ['label', 'href', 'icon'], ['id', 'section']) ?? {};
      let section: string | undefined;
      if (o.section !== undefined) {
        section = r.str(o.section, `${at}.section`, 32);
        if (!Object.hasOwn(sections, section)) {
          r.fail(`${at}.section`, 'Seção inexistente.');
        }
      }
      return {
        id: '',
        label: r.str(o.label, `${at}.label`, T.short),
        href: r.href(o.href, `${at}.href`, section !== undefined),
        icon: r.str(o.icon, `${at}.icon`, T.short),
        ...(section !== undefined && { section }),
      };
    }),
    root.nav,
    'nav',
    'nav'
  );

  const steps = r.withIds(
    r.list(root.steps, 'steps', MIN.steps, MAX.steps, (raw, at) => {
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
    }),
    root.steps,
    'steps',
    'step'
  );

  const regions = r.withIds(
    r.list(root.regions, 'regions', MIN.regions, MAX.regions, (raw, at) => {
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
    }),
    root.regions,
    'regions',
    'region'
  );

  const quests = r.withIds(
    r.list(root.quests, 'quests', MIN.quests, MAX.quests, (raw, at) => {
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
    }),
    root.quests,
    'quests',
    'quest'
  );

  const news = r.withIds(
    r.list(root.news, 'news', MIN.news, MAX.news, (raw, at) => {
      const o =
        r.obj(raw, at, ['date', 'title', 'copy', 'image'], ['id']) ?? {};
      return {
        id: '',
        date: r.str(o.date, `${at}.date`, T.short),
        title: r.str(o.title, `${at}.title`, T.title),
        copy: r.str(o.copy, `${at}.copy`, T.copy, true),
        image: r.image(o.image, `${at}.image`, FALLBACK_ART.news),
      };
    }),
    root.news,
    'news',
    'news'
  );

  const events = r.withIds(
    r.list(root.events, 'events', MIN.events, MAX.events, (raw, at) => {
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
    }),
    root.events,
    'events',
    'event'
  );

  const characters = r.withIds(
    r.list(
      root.characters,
      'characters',
      MIN.characters,
      MAX.characters,
      (raw, at) => {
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
      }
    ),
    root.characters,
    'characters',
    'char'
  );

  const topics = r.withIds(
    r.list(root.topics, 'topics', MIN.topics, MAX.topics, (raw, at) => {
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
    }),
    root.topics,
    'topics',
    'topic'
  );

  const mapRaw =
    r.obj(root.map, 'map', ['image', 'eyebrow', 'title', 'items', 'action']) ??
    {};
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

  const layoutRaw = root.layout;
  const layout = r.list<IPortalLayoutBlock>(
    layoutRaw,
    'layout',
    0,
    MAX.layout,
    (raw, at) => {
      const o = r.obj(raw, at, ['id', 'type', 'enabled']) ?? {};
      const type = (PORTAL_BLOCK_TYPES as readonly string[]).includes(
        o.type as string
      )
        ? (o.type as PortalBlockType)
        : null;
      if (!type) r.fail(`${at}.type`, 'Tipo de bloco inválido.');
      if (typeof o.enabled !== 'boolean') {
        r.fail(`${at}.enabled`, 'Precisa ser verdadeiro ou falso.');
      }
      if (typeof o.id !== 'string' || !ITEM_ID.test(o.id)) {
        r.fail(`${at}.id`, 'Identificador inválido.');
      }
      return {
        id: typeof o.id === 'string' ? o.id : '',
        type: type ?? 'hero',
        enabled: o.enabled === true,
      };
    }
  );
  const layoutIds = new Set<string>();
  layout.forEach((block, index) => {
    if (layoutIds.has(block.id)) {
      r.fail(`layout[${index}].id`, 'Identificador repetido.');
    }
    layoutIds.add(block.id);
  });

  let feeds: IPortalContent['feeds'];
  if (root.feeds !== undefined) {
    const f = r.obj(root.feeds, 'feeds', ['characters', 'topics']) ?? {};
    for (const key of ['characters', 'topics'] as const) {
      const o = r.obj(f[key], `feeds.${key}`, ['mode']) ?? {};
      if (o.mode !== 'manual') r.fail(`feeds.${key}.mode`, 'Use "manual".');
    }
    feeds = { characters: { mode: 'manual' }, topics: { mode: 'manual' } };
  }

  return {
    schemaVersion: 1,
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
    journeyTitle: r.str(root.journeyTitle, 'journeyTitle', T.title),
    worldTitle: r.str(root.worldTitle, 'worldTitle', T.title),
    labels: {
      steps: r.str(labelsRaw.steps, 'labels.steps', T.label),
      regions: r.str(labelsRaw.regions, 'labels.regions', T.label),
      characters: r.str(labelsRaw.characters, 'labels.characters', T.label),
    },
    nav,
    sections,
    headings,
    steps,
    regions,
    quests,
    news,
    events,
    characters,
    topics,
    map: {
      image: r.image(mapRaw.image, 'map.image', FALLBACK_ART.map),
      eyebrow: r.str(mapRaw.eyebrow, 'map.eyebrow', T.short * 2),
      title: r.str(mapRaw.title, 'map.title', T.title),
      items: r.strings(
        mapRaw.items,
        'map.items',
        MIN.mapItems,
        MAX.mapItems,
        T.label
      ),
      action: r.action(mapRaw.action, 'map.action'),
    },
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
    layout,
    ...(feeds && { feeds }),
  };
}

/** Strict gate for everything that is written (draft, publish, restore). */
export function validatePortalContent(raw: unknown): PortalValidation {
  const r = new Reader(false);
  let size = 0;
  try {
    size = JSON.stringify(raw)?.length ?? 0;
  } catch {
    return { ok: false, errors: [{ path: '', message: 'Conteúdo inválido.' }] };
  }
  if (size > PORTAL_JSON_MAX) {
    return {
      ok: false,
      errors: [{ path: '', message: 'O conteúdo passa de 200 KB.' }],
    };
  }
  const content = build(raw, r);
  if (!content || r.errors.length > 0) {
    return { ok: false, errors: r.errors };
  }
  return { ok: true, content };
}

/**
 * Tolerant read for the public page: an invalid href becomes "not registered"
 * and an invalid image becomes equivalent art. If the structure does not close,
 * the built-in content is served.
 */
export function sanitizePortalContent(raw: unknown): IPortalContent {
  try {
    const r = new Reader(true);
    const content = build(raw, r);
    if (content && r.errors.length === 0) return content;
  } catch {
    // fall through to the built-in content
  }
  return PORTAL_CONTENT;
}
