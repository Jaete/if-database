'use client';

import { useContext } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { TavernIdentityContext } from '../identity';
import TavernEmbedHandles from '../handles';

interface IProps {
  children: React.ReactNode;
}

/** Holds a game back until the forum said who is playing (or that nobody is). */
const WhenIdentified = ({ children }: IProps) => {
  const handles = useCssHandles(TavernEmbedHandles);
  const settled = useContext(TavernIdentityContext);

  if (!settled) {
    return (
      <p className={handles.tavernEmbedWait} role="status">
        Puxando uma cadeira...
      </p>
    );
  }
  return children;
};

export default WhenIdentified;
