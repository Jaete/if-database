import type { IClassKit } from '../db/classes/classKit.d';
import DeificOrderModel from '../db/deificOrders/deificOrders';
import DeityModel from '../db/deities/deities';
import DomainModel from '../db/domains/domains';
import {
  toClassSheet,
  type IPlayerClassSource,
} from '../lib/classRules/fromPlayer';
import {
  hasDevotion,
  heldDevotion,
  withDevotionOptions,
  type IDevotionCatalog,
  type IDevotionData,
} from '../lib/pantheon/devotionRules';

/** Database reads of the devotion of a class with a Deific Order. */

/** Names and links only: no lore, no power text. */
async function loadDevotionCatalog(
  classSlug: string
): Promise<IDevotionCatalog> {
  const [orders, deities, domains] = await Promise.all([
    DeificOrderModel.find({ classSlug })
      .select('-_id deitySlug classSlug name affinity')
      .lean<IDevotionCatalog['orders']>(),
    DeityModel.find()
      .select('-_id slug name domains.slug domains.label favoriteWeapons')
      .lean<IDevotionCatalog['deities']>(),
    DomainModel.find()
      .select('-_id slug name')
      .lean<IDevotionCatalog['domains']>(),
  ]);
  return { orders, deities, domains };
}

/** The kit ready to be judged against a sheet; untouched without an Order. */
export async function withDevotion(kit: IClassKit): Promise<IClassKit> {
  return hasDevotion(kit)
    ? withDevotionOptions(kit, await loadDevotionCatalog(kit.slug))
    : kit;
}

/** `withDevotion` plus the texts of what this sheet holds. */
export async function loadSheetDevotion(
  kit: IClassKit,
  player: IPlayerClassSource
): Promise<{ kit: IClassKit; data: IDevotionData } | null> {
  if (!hasDevotion(kit)) return null;
  const held = heldDevotion(kit, toClassSheet(kit, player));
  const [catalog, order, domains] = await Promise.all([
    loadDevotionCatalog(kit.slug),
    held
      ? DeificOrderModel.findOne({
          classSlug: kit.slug,
          deitySlug: held.deitySlug,
        })
          .select('-_id levelOneAbility aspects')
          .lean<IDevotionData['order']>()
      : null,
    held?.domainSlugs.length
      ? DomainModel.find({ slug: { $in: held.domainSlugs } })
          .select('-_id slug powers')
          .lean<IDevotionData['domains']>()
      : [],
  ]);
  return {
    kit: withDevotionOptions(kit, catalog),
    data: { catalog, order, domains },
  };
}
