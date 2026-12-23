// No 'use server': server-only reads of confidential data. The classification
// must not reach the browser as is.

import HybridRowModel from '../db/hybridMatrix/hybridRows';
import type { IHybridRow } from '../db/hybridMatrix/hybridRow.d';

/** Rows of the given races, or the whole matrix. */
export async function getHybridRows(races?: string[]): Promise<IHybridRow[]> {
  return HybridRowModel.find(races ? { race: { $in: races } } : {})
    .select('-_id')
    .lean<IHybridRow[]>();
}
