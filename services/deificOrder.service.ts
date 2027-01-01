import DeificOrder from '../db/deificOrders/deificOrders';
import type IDeificOrder from '../db/deificOrders/deificOrder';

/** A deity has at most one order, and may have none. */
export async function getDeificOrderByDeity(deitySlug: string) {
  return DeificOrder.findOne({ deitySlug }).select('-__v').lean<IDeificOrder>();
}
