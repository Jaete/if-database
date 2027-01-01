import { LISTED } from '../db/compendium/fields';
import DeificOrder from '../db/deificOrders/deificOrders';
import type IDeificOrder from '../db/deificOrders/deificOrder';
import Spell from '../db/spells/spells';
import {
  saveImported,
  type IImportOptions,
  type IImportResult,
} from './importGuard';

/** A deity has at most one order, and may have none. */
export async function getDeificOrderByDeity(deitySlug: string) {
  return DeificOrder.findOne({ deitySlug })
    .select('-__v -importHash')
    .lean<IDeificOrder>();
}

/**
 * The order as players may see it: a spell keeps its link only while its
 * record is listed. The name is the order's own text and always shows.
 */
export async function withListedSpellLinks(
  order: IDeificOrder
): Promise<IDeificOrder> {
  const slugs = order.grantedSpells.flatMap((s) => s.spellSlug ?? []);
  const listed = await Spell.find({ slug: { $in: slugs }, ...LISTED })
    .select('slug')
    .lean<{ slug: string }[]>();
  const visible = new Set(listed.map((s) => s.slug));
  return {
    ...order,
    grantedSpells: order.grantedSpells.map(({ name, level, spellSlug }) => ({
      name,
      level,
      ...(spellSlug && visible.has(spellSlug) ? { spellSlug } : {}),
    })),
  };
}

/** Writes an imported order by deity; see `importGuard` for what is kept. */
export async function saveImportedOrder(
  data: IDeificOrder,
  options?: IImportOptions
): Promise<IImportResult> {
  return saveImported(
    DeificOrder,
    { deitySlug: data.deitySlug },
    data,
    options
  );
}
