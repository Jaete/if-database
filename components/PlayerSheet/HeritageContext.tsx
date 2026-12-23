'use client';

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { IHeritageState } from './useHeritageState';

/** What only the owner and the sheet's staff see of a mixed character. */
const HeritageContext = createContext<IHeritageState>({
  status: 'off',
  heritage: null,
  retry: () => {},
});

export const useHeritage = () => useContext(HeritageContext);

export const HeritageProvider = ({
  value,
  children,
}: {
  value: IHeritageState;
  children: ReactNode;
}) => (
  <HeritageContext.Provider value={value}>{children}</HeritageContext.Provider>
);
