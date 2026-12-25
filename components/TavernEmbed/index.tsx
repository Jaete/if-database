'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEmbedIdentity } from '@/hooks/useEmbedIdentity';
import { TavernContext, type ITavern } from '@/hooks/useTavern';
import { CompressIcon, ExpandIcon } from '../Icons';
import { TavernIdentityContext } from './identity';
import TavernEmbedHandles from './handles';
import '@/styles/components/tavernEmbed.scss';

interface IProps {
  forumOrigin: string;
  children: React.ReactNode;
}

const onFullscreen = (notify: () => void) => {
  document.addEventListener('fullscreenchange', notify);
  return () => document.removeEventListener('fullscreenchange', notify);
};

/** The card table has no portrait layout: phones turn it sideways. */
const turnCards = async () => {
  if (!window.location.pathname.endsWith('/cartas')) return;
  if (!window.matchMedia('(pointer: coarse)').matches) return;
  const orientation = window.screen.orientation as ScreenOrientation & {
    lock?: (to: 'landscape') => Promise<void>;
  };
  await orientation.lock?.('landscape');
};

const toggleFullscreen = () => {
  // The whole document, so dialogs portaled to <body> stay visible.
  const request = document.fullscreenElement
    ? document.exitFullscreen()
    : document.documentElement.requestFullscreen().then(turnCards);
  // Refused or unsupported: the frame stays as it is.
  request.catch(() => {});
};

/**
 * Frame of the tavern inside a forum post. Lives in the segment layout, so the
 * forum identification happens once and survives moving between the screens.
 */
const TavernEmbed = ({ forumOrigin, children }: IProps) => {
  const handles = useCssHandles(TavernEmbedHandles);
  const { state, identity, refresh } = useEmbedIdentity({ forumOrigin });
  const full = useSyncExternalStore(
    onFullscreen,
    () => !!document.fullscreenElement,
    () => false
  );
  // False without allow="fullscreen" on the iframe, and on iPhones.
  const canFill = useSyncExternalStore(
    onFullscreen,
    () => !!document.fullscreenEnabled,
    () => false
  );
  const forumUserId =
    state === 'identified' ? (identity?.forumUserId ?? null) : null;
  const tavern = useMemo<ITavern>(
    () => ({
      base: '/embed/taverna',
      embed: true,
      forumUserId,
      identify: refresh,
    }),
    [forumUserId, refresh]
  );
  const Icon = full ? CompressIcon : ExpandIcon;
  const label = full ? 'Sair da tela cheia' : 'Tela cheia';

  return (
    <TavernContext.Provider value={tavern}>
      <TavernIdentityContext.Provider value={state !== 'unknown'}>
        {children}
        {canFill && (
          <button
            type="button"
            className={handles.tavernEmbedFull}
            onClick={toggleFullscreen}
            aria-label={label}
            title={label}
          >
            <Icon className={handles.tavernEmbedFullIcon} />
          </button>
        )}
      </TavernIdentityContext.Provider>
    </TavernContext.Provider>
  );
};

export default TavernEmbed;
