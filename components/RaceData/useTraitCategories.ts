'use client';

import { useMemo, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import type { TTraitCategoriesResult } from '@/lib/hybrid/categories';
import type { ITraitCategoryContext } from './categoryContext';

/** The page's category read, and the retry that asks the server again. */
export const useTraitCategories = (
  race: string,
  result: TTraitCategoriesResult | undefined
) => {
  const router = useRouter();
  const [loading, startTransition] = useTransition();

  const context = useMemo<ITraitCategoryContext | null>(
    () =>
      result === undefined
        ? null
        : {
            race,
            categories: result === 'error' ? undefined : result,
            loading,
          },
    [race, result, loading]
  );

  return {
    context,
    failed: result === 'error',
    loading,
    retry: () => startTransition(() => router.refresh()),
  };
};
