import { createContext } from 'react';
import type { TTraitCategories } from '@/lib/hybrid/categories';

export interface ITraitCategoryContext {
  race: string;
  categories?: TTraitCategories;
  loading: boolean;
}

/** `null` outside the race pages that serve staff: no badge at all. */
export const TraitCategoryContext = createContext<ITraitCategoryContext | null>(
  null
);
