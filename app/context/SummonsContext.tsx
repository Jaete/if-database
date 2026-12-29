'use client';

import { createContext, useContext } from 'react';
import type { ISummonView, TUse } from '@/db/summons/summon';
import { usesOf } from '@/lib/summon/uses';
import { createEntityContext } from './createEntityContext';

const CATALOGS = {
  summon: createEntityContext<ISummonView>({
    basePath: '/api/summons',
    label: 'invocação',
    providerName: 'SummonsProvider',
  }),
  animal: createEntityContext<ISummonView>({
    basePath: '/api/animals',
    label: 'animal',
    providerName: 'SummonsProvider',
  }),
};

/** Which catalog of the species the screen is. */
const UseContext = createContext<TUse>('summon');

interface IProps {
  children: React.ReactNode;
  initialSummons?: ISummonView[];
  use?: TUse;
}

export default function SummonsProvider({
  children,
  initialSummons,
  use = 'summon',
}: IProps) {
  const { Provider } = CATALOGS[use];
  return (
    <UseContext.Provider value={use}>
      <Provider initialItems={initialSummons}>{children}</Provider>
    </UseContext.Provider>
  );
}

export function useSummons() {
  const use = useContext(UseContext);
  const entity = CATALOGS[use];
  const { items, loading, create, update, reload } = entity.useEntities();
  return {
    use,
    summons: items,
    loading,
    create,
    reload,
    /** A species that left this catalog leaves the list. */
    update: async (summon: ISummonView) => {
      const saved = await update(summon);
      if (saved && !usesOf(saved).includes(use)) await reload();
      return saved;
    },
    /** The species as stored now. */
    fresh: async (slug: string): Promise<ISummonView> => {
      const response = await fetch(
        `/api/${use === 'animal' ? 'animals' : 'summons'}/${slug}`,
        { cache: 'no-store' }
      );
      if (!response.ok) throw new Error('Não consegui ler a espécie.');
      return response.json();
    },
    /** Unlike the context's `erase`, throws with what the server said. */
    remove: async (slug: string) => {
      await entity.api.remove(slug);
      await reload();
    },
  };
}
