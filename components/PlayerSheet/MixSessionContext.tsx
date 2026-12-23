'use client';

import { createContext, useContext } from 'react';
import type { ReactNode } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import { HeritageProvider } from './HeritageContext';
import { useMixSessionState, type IMixSession } from './useMixSessionState';

const MixSessionContext = createContext<IMixSession>({
  saved: { raceId: '', choice: {}, text: '', version: '' },
  preview: null,
  hand: null,
  setHand: () => {},
});

export const useMixSession = () => useContext(MixSessionContext);

/**
 * The race draft of a point-based mix, evaluated here because only the staff
 * edits it. While there is one, what is private in the sheet reads from it.
 */
export const MixSessionProvider = ({
  player,
  children,
}: {
  player: IPublicPlayer;
  children: ReactNode;
}) => {
  const { session, heritage } = useMixSessionState(player);
  return (
    <MixSessionContext.Provider value={session}>
      <HeritageProvider value={heritage}>{children}</HeritageProvider>
    </MixSessionContext.Provider>
  );
};
