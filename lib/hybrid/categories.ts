/**
 * The staff-only view of the matrix on race pages: a category per trait, and
 * nothing else from the row. Built on the server.
 */

import type { IHybridRow } from '../../db/hybridMatrix/hybridRow.d';
import { rowKey } from './matrix';

export type TTraitCategory = 'comum' | 'forte' | 'restrita';

/** By `matrixKey`. `null` is a classified trait that gets no badge. */
export type TTraitCategories = Record<string, TTraitCategory | null>;

/** What a race page receives; 'error' when the read failed. */
export type TTraitCategoriesResult = TTraitCategories | 'error';

const CATEGORY = { C: 'comum', S: 'forte', R: 'restrita', A: null } as const;

export const toTraitCategories = (rows: IHybridRow[]): TTraitCategories =>
  Object.fromEntries(rows.map((row) => [rowKey(row), CATEGORY[row.cls]]));
