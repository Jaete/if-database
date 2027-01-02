import type IDeificOrder from '../db/deificOrders/deificOrder';
import type IDeity from '../db/deities/deity';
import type { TDeityCategory } from '../db/deities/deity';
import { deityArt } from '../lib/pantheon/art';
import { DEITY_ROSTER } from '../lib/pantheon/roster';
import { swr } from '../lib/swrCache';
import {
  getDeificOrderByDeity,
  withListedSpellLinks,
} from './deificOrder.service';
import { getDeityBySlug, getDeityCards, getDeitySlugs } from './deity.service';
import { deitySlug } from './deityTopic.service';

// How old a cached answer may be before it is reloaded in the background.
const FRESH_MS = 30_000;

async function loadPantheonGroups() {
  const deities = await getDeityCards();
  const bySlug = new Map(deities.map((deity) => [deity.slug, deity]));

  return DEITY_ROSTER.map(
    (
      group
    ): Omit<typeof group, 'deities'> & {
      category: TDeityCategory;
      deities: ((typeof group.deities)[number] & {
        slug: string;
        page?: { image?: string; keywords: string };
      })[];
    } => ({
      ...group,
      deities: group.deities.map((entry) => {
        const slug = deitySlug(entry.name);
        const deity = bySlug.get(slug);
        return {
          ...entry,
          slug,
          page: deity && {
            image: deityArt(slug, deity),
            keywords: [
              ...deity.titles,
              ...deity.portfolio,
              ...deity.domains.map((domain) => domain.label),
              deity.orderName,
            ].join(' '),
          },
        };
      }),
    })
  );
}

/** The Pantheon index: the static roster plus what the database has of each. */
export function getPantheonGroups() {
  return swr('pantheon', FRESH_MS, loadPantheonGroups);
}

async function loadDeityPage(slug: string): Promise<{
  deity: IDeity;
  order?: IDeificOrder;
  registered: string[];
} | null> {
  // Together: each round trip to the database is slow.
  const [deity, order, registered] = await Promise.all([
    getDeityBySlug(slug),
    getDeificOrderByDeity(slug),
    getDeitySlugs(),
  ]);
  if (!deity) return null;
  return JSON.parse(
    JSON.stringify({
      deity: { ...deity, image: deityArt(slug, deity) },
      order: order ? await withListedSpellLinks(order) : undefined,
      registered,
    })
  );
}

/** Everything a deity page shows, as plain data; `null` without a page. */
export function getDeityPage(slug: string) {
  return swr(`deity:${slug}`, FRESH_MS, () => loadDeityPage(slug));
}
