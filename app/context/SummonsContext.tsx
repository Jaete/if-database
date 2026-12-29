'use client';

import type { ISummonView } from '@/db/summons/summon';
import { createEntityContext } from './createEntityContext';

const entity = createEntityContext<ISummonView>({
  basePath: '/api/summons',
  label: 'invocação',
  providerName: 'SummonsProvider',
});

interface IProps {
  children: React.ReactNode;
  initialSummons?: ISummonView[];
}

export default function SummonsProvider({ children, initialSummons }: IProps) {
  return (
    <entity.Provider initialItems={initialSummons}>{children}</entity.Provider>
  );
}

export function useSummons() {
  const { items, loading, create, update, reload } = entity.useEntities();
  return {
    summons: items,
    loading,
    create,
    update,
    /** Unlike the context's `erase`, throws with what the server said. */
    remove: async (slug: string) => {
      await entity.api.remove(slug);
      await reload();
    },
  };
}
