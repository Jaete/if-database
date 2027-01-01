import type { IClassKit } from '../db/classes/classKit.d';
import CharacterClassModel from '../db/classes/classes';
import { LISTED } from '../db/compendium/fields';
import DeificOrderModel from '../db/deificOrders/deificOrders';
import DeityModel from '../db/deities/deities';
import DomainModel from '../db/domains/domains';
import SpellModel from '../db/spells/spells';
import {
  toClassSheet,
  type IPlayerClassSource,
} from '../lib/classRules/fromPlayer';
import {
  grantedSpellsOf,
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
          .select('-_id levelOneAbility aspects grantedSpells')
          .lean<IDevotionData['order']>()
      : null,
    held?.domainSlugs.length
      ? DomainModel.find({ slug: { $in: held.domainSlugs } })
          .select('-_id slug powers grantedSpells')
          .lean<IDevotionData['domains']>()
      : [],
  ]);
  const listed = await listedSlugs(
    [order, ...domains].flatMap((s) => s?.grantedSpells ?? [])
  );
  const onlyListed = <T extends { spellSlug?: string }>(spells: T[] = []) =>
    spells.filter((s) => listed.has(s.spellSlug ?? ''));
  return {
    kit: withDevotionOptions(kit, catalog),
    data: {
      catalog,
      order: order && {
        ...order,
        grantedSpells: onlyListed(order.grantedSpells),
      },
      domains: domains.map((d) => ({
        ...d,
        grantedSpells: onlyListed(d.grantedSpells),
      })),
    },
  };
}

/** A draft or archived spell is not authorized: not even its slug travels. */
async function listedSlugs(spells: { spellSlug?: string }[]) {
  const slugs = spells.flatMap((s) => s.spellSlug ?? []);
  const found = slugs.length
    ? await SpellModel.find({ ...LISTED, slug: { $in: slugs } })
        .select('-_id slug')
        .lean<{ slug: string }[]>()
    : [];
  return new Set(found.map((s) => s.slug));
}

/** What the Order and Domains of these picks authorize; see `grantedSpellsOf`. */
export async function loadGrantedSpells(
  kit: IClassKit,
  player: IPlayerClassSource
) {
  const devotion = await loadSheetDevotion(kit, player);
  return devotion
    ? grantedSpellsOf(
        devotion.kit,
        toClassSheet(devotion.kit, player),
        devotion.data
      )
    : undefined;
}

/** Deity of the Order these picks hold: the principal faith. */
export async function orderDeityName(
  classId: unknown,
  player: IPlayerClassSource
): Promise<string | undefined> {
  const id = String(classId ?? '');
  if (!/^[0-9a-f]{24}$/i.test(id)) return undefined;
  const klass = await CharacterClassModel.findById(id)
    .select('kit')
    .lean<{ kit?: IClassKit }>();
  if (!klass?.kit || !hasDevotion(klass.kit)) return undefined;
  const held = heldDevotion(klass.kit, toClassSheet(klass.kit, player));
  if (!held) return undefined;
  const deity = await DeityModel.findOne({ slug: held.deitySlug })
    .select('-_id name')
    .lean<{ name: string }>();
  return deity?.name;
}
