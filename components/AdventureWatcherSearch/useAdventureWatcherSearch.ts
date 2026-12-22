'use client';

import { useEffect, useRef, useState } from 'react';
import type { IPlayerSearchResult } from '@/services/adventureWatchers.service';

const DEBOUNCE_MS = 300;
export const MIN_QUERY = 2;

/** Debounced account search and the add of one result. */
export const useAdventureWatcherSearch = (
  onSearch: (
    query: string,
    signal: AbortSignal
  ) => Promise<IPlayerSearchResult[]>,
  onAdd: (forumUserId: number) => Promise<string | null>
) => {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{
    query: string;
    players: IPlayerSearchResult[];
    error: string;
  } | null>(null);
  const [addingId, setAddingId] = useState<number | null>(null);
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

  const add = async (forumUserId: number) => {
    setAddingId(forumUserId);
    setAddError('');
    const message = await onAdd(forumUserId);
    setAddingId(null);
    if (message) setAddError(message);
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
    addingId,
    addError,
    add,
  };
};
