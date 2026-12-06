'use client';

import { createContext, useContext } from 'react';

// Who is on the forum (null until the forum answers) and the simple visual
// mode, for the blocks that depend on them without prop drilling.
export interface IPortalSession {
  loggedIn: boolean | null;
  simple: boolean;
}

export const PortalSessionContext = createContext<IPortalSession>({
  loggedIn: null,
  simple: false,
});

export const usePortalSession = () => useContext(PortalSessionContext);
