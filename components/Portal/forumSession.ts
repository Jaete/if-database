'use client';

import { createContext, useContext } from 'react';

import type { PortalTheme } from '@/lib/forumSession';

// Who is on the forum (null until the forum answers), the simple visual mode
// and the theme saver, for what depends on them without prop drilling.
export interface IPortalSession {
  loggedIn: boolean | null;
  simple: boolean;
  saveTheme: (theme: PortalTheme) => void;
}

export const PortalSessionContext = createContext<IPortalSession>({
  loggedIn: null,
  simple: false,
  saveTheme: () => {},
});

export const usePortalSession = () => useContext(PortalSessionContext);
