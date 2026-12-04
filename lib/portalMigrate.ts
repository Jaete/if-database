// Pure v1 -> v2 upgrade of the portal content (never throws, idempotent).
// v2 or non-v1 input passes through untouched. v1 `layout` (never read by the
// v1 render) and `feeds` are dropped; the 6 legacy rows are always rebuilt.
import type { IPortalContent, IPortalRow } from '../db/portal/portal';

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// Missing v1 fields stay undefined / empty; no text is invented.
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const SOURCE = { mode: 'manual' } as const;

export function upgradePortalContent(raw: unknown): unknown {
  try {
    if (!isObj(raw) || raw.schemaVersion !== 1) return raw;
    const labels = isObj(raw.labels) ? raw.labels : {};
    const headings = isObj(raw.headings) ? raw.headings : {};
    const heading = (k: string) => headings[k];

    const list_ = (
      id: string,
      type: string,
      items: unknown,
      extra: Obj
    ): Obj => ({
      id,
      type,
      source: { ...SOURCE },
      ...extra,
      items: list(items),
    });

    const blocks = {
      steps: list_('guia', 'steps', raw.steps, {
        title: raw.journeyTitle,
        label: labels.steps,
      }),
      regions: list_('mundo', 'regions', raw.regions, {
        title: raw.worldTitle,
        label: labels.regions,
      }),
      quests: list_('aventuras', 'quests', raw.quests, {
        heading: heading('quests'),
      }),
      news: list_('avisos', 'news', raw.news, { heading: heading('news') }),
      characters: list_('personagens', 'characters', raw.characters, {
        heading: heading('roster'),
        label: labels.characters,
      }),
      events: list_('eventos', 'events', raw.events, {
        heading: heading('agenda'),
      }),
      topics: list_('forum', 'topics', raw.topics, {
        heading: heading('topics'),
      }),
      map: {
        id: 'mapa',
        type: 'map',
        ...(isObj(raw.map) ? raw.map : {}),
      },
    };

    const row = (id: string, kind: IPortalRow['kind'], ...b: Obj[]): Obj => ({
      id,
      kind,
      blocks: b,
    });

    const out: Obj = {
      schemaVersion: 2,
      logo: raw.logo,
      eyebrow: raw.eyebrow,
      hero: raw.hero,
      nav: raw.nav,
      sections: raw.sections,
      rows: [
        row('linha-1', 'single', blocks.steps),
        row('linha-2', 'single', blocks.regions),
        row('linha-3', 'pair', blocks.quests, blocks.news),
        row('linha-4', 'pair', blocks.characters, blocks.events),
        row('linha-5', 'single', blocks.topics),
        row('linha-6', 'single', blocks.map),
      ],
      footer: raw.footer,
      socials: raw.socials,
    };
    // Keep the key set stable: drop undefined values (JSON-equivalent).
    return JSON.parse(JSON.stringify(out)) as IPortalContent;
  } catch {
    return raw;
  }
}
