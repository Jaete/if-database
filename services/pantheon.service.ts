import type IDeificOrder from '../db/deificOrders/deificOrder';
import type IDeity from '../db/deities/deity';
import type { TDeityCategory } from '../db/deities/deity';
import { deityArt } from '../lib/pantheon/art';
import { DEITY_ROSTER } from '../lib/pantheon/roster';
import {
  getDeificOrderByDeity,
  withListedSpellLinks,
} from './deificOrder.service';
import { getDeityBySlug, getDeityCards, getDeitySlugs } from './deity.service';
import { deitySlug } from './deityTopic.service';

/** The Pantheon index: the static roster plus what the database has of each. */
export async function getPantheonGroups() {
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

/** Everything a deity page shows, as plain data; `null` without a page. */
export async function getDeityPage(slug: string): Promise<{
  deity: IDeity;
  order?: IDeificOrder;
  registered: string[];
} | null> {
  const deity = await getDeityBySlug(slug);
  if (!deity) return null;
  const [order, registered] = await Promise.all([
    getDeificOrderByDeity(slug),
    getDeitySlugs(),
  ]);
  return JSON.parse(
    JSON.stringify({
      deity: { ...deity, image: deityArt(slug, deity) },
      order: order ? await withListedSpellLinks(order) : undefined,
      registered,
    })
  );
}
