'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { forumReturnPath } from '@/lib/safePath';

const KEY = 'ifdb_contas_voltar';

const fromUrl = () => new URLSearchParams(window.location.search).get('voltar');

function read(): string {
  try {
    return forumReturnPath(fromUrl() ?? window.sessionStorage.getItem(KEY));
  } catch {
    return forumReturnPath(fromUrl());
  }
}

const subscribe = () => () => {};

/**
 * The forum page the person came from (`?voltar=`), kept for this tab because
 * the forum proof and the account switch leave and come back without it.
 */
export const useForumReturn = (forumOrigin: string) => {
  const path = useSyncExternalStore(subscribe, read, () => '/forum');

  useEffect(() => {
    const raw = fromUrl();
    if (raw === null) return;
    try {
      window.sessionStorage.setItem(KEY, raw);
    } catch {
      // The link then falls back to the forum index.
    }
  }, []);

  return `${forumOrigin}${path}`;
};
