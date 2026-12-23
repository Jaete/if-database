'use client';

import { useEffect, useRef, useState } from 'react';
import type { IPlayerSearchResult } from '@/services/adventureWatchers.service';

const DEBOUNCE_MS = 300;
export const MIN_QUERY = 2;

/** Debounced account search and the add of the marked results, together. */
export const useAdventureWatcherSearch = (
  onSearch: (
    query: string,
    signal: AbortSignal
  ) => Promise<IPlayerSearchResult[]>,
  onAdd: (forumUserIds: number[]) => Promise<string | null>
) => {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{
    query: string;
    players: IPlayerSearchResult[];
    error: string;
  } | null>(null);
  // Kept apart from the results: the marks survive a new search.
  const [selected, setSelected] = useState<IPlayerSearchResult[]>([]);
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState('');

  // The callers pass new functions on every render: only the text re-searches.
  const searchRef = useRef(onSearch);
  useEffect(() => {
    searchRef.current = onSearch;
  }, [onSearch]);

  const text = query.trim();
  useEffect(() => {
    if (text.length < MIN_QUERY) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchRef
        .current(text, controller.signal)
        .then((players) => {
          if (!controller.signal.aborted) {
            setResult({ query: text, players, error: '' });
          }
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          const message = error instanceof Error ? error.message : '';
          setResult({
            query: text,
            players: [],
            error: message || 'Não foi possível buscar.',
          });
        });
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text]);

  const toggle = (player: IPlayerSearchResult) =>
    setSelected((list) =>
      list.some((p) => p.forumUserId === player.forumUserId)
        ? list.filter((p) => p.forumUserId !== player.forumUserId)
        : [...list, player]
    );

  const add = async (ids: number[]) => {
    setAdding(true);
    setAddError('');
    const message = await onAdd(ids);
    setAdding(false);
    if (message) setAddError(message);
    else setSelected([]);
  };

  const short = text.length < MIN_QUERY;
  const current = !short && result?.query === text ? result : null;
  return {
    query,
    setQuery,
    short,
    loading: !short && !current,
    players: current?.players ?? [],
    error: current?.error ?? '',
    selected,
    toggle,
    adding,
    addError,
    add,
  };
};
