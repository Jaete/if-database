// No 'use server': server-only. The result goes into the page payload, so the
// role check lives here, next to the read.

import { toTraitCategories } from '../lib/hybrid/categories';
import type { TTraitCategoriesResult } from '../lib/hybrid/categories';
import { isStaff } from '../lib/roles';
import { getAuthorizedSession } from './auth.service';
import { getHybridRows } from './hybridMatrix.service';

/** `undefined` for everyone but staff. Call after `connectDB()`. */
export async function getStaffTraitCategories(
  race: string
): Promise<TTraitCategoriesResult | undefined> {
  const session = await getAuthorizedSession();
  if (!isStaff(session?.role)) return undefined;
  try {
    return toTraitCategories(await getHybridRows([race]));
  } catch (error) {
    console.error('Trait categories failed to load', error);
    return 'error';
  }
}
