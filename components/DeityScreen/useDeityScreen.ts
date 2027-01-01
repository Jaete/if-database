'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';

export type TDeityPage = 'divindade' | 'lore' | 'devocao' | 'ordem';

export const DEITY_PAGES: readonly {
  id: TDeityPage;
  label: string;
  short: string;
  question: string;
}[] = [
  {
    id: 'divindade',
    label: 'Divindade',
    short: 'Divindade',
    question: 'Quem é e o que rege',
  },
  {
    id: 'lore',
    label: 'Lore',
    short: 'Lore',
    question: 'História, relações e ritos',
  },
  {
    id: 'devocao',
    label: 'Devoção',
    short: 'Devoção',
    question: 'Domínios, arma e traço',
  },
  {
    id: 'ordem',
    label: 'Ordem Deífica',
    short: 'Ordem',
    question: 'Benefícios do Clérigo',
  },
];

const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  window.addEventListener('popstate', onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
    window.removeEventListener('popstate', onChange);
  };
};

/**
 * The open page lives in the URL hash; `#lore-<seção>` is a lore anchor. Over
 * another page the caller keeps that hash itself (`local`).
 */
export function useDeityScreen(local?: string) {
  const rootRef = useRef<HTMLDivElement>(null);
  const urlHash = useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => ''
  );
  const hash = local ?? urlHash;
  const anchor = hash.startsWith('lore-') ? hash : '';
  const page: TDeityPage = anchor
    ? 'lore'
    : (DEITY_PAGES.find((p) => p.id === hash)?.id ?? 'divindade');

  useEffect(() => {
    if (anchor) {
      document.getElementById(anchor)?.scrollIntoView();
      return;
    }
    // The main area scrolls on wide boxes, the whole shell on the phone.
    rootRef.current
      ?.querySelectorAll('[data-deity-scroll]')
      .forEach((box) => (box.scrollTop = 0));
  }, [page, anchor]);

  return { rootRef, page };
}
