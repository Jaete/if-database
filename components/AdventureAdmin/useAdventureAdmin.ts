'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import {
  DEFAULT_ADVENTURE_PARAMS,
  fetchAdventureList,
  fetchNarrators,
  type AdventureSort,
  type AdventureStatusFilter,
  type AdventureXpFilter,
  type IAdventureList,
  type IAdventureListParams,
  type INarratorOption,
} from '@/lib/adventureAdminClient';

export type AdventureAdminAccess = 'ok' | 'anonymous' | 'denied';
export type AdventureAdminPhase = 'loading' | 'error' | 'denied' | 'ready';

const DEBOUNCE_MS = 300;

const keyOf = (params: IAdventureListParams, attempt: number) =>
  JSON.stringify([
    params.q,
    params.status,
    params.xp,
    params.sort,
    params.page,
    attempt,
  ]);

interface IOptions {
  /** First page, rendered by the server for the defaults; null when not allowed there. */
  initialList: IAdventureList | null;
  narrators: INarratorOption[] | null;
  access: AdventureAdminAccess;
  /** The server's verdict: admin linked to the forum. */
  canWrite: boolean;
}

/**
 * State of the admin adventure list: filters, debounced search, pagination and
 * the request that follows them (an older answer never overwrites a newer one).
 * The detail screen can reuse the same `access`/`canWrite`/`narrators` logic.
 */
export const useAdventureAdmin = ({
  initialList,
  narrators: initialNarrators,
  access,
  canWrite: serverCanWrite,
}: IOptions) => {
  const { user } = useAuth();

  // Opened while logged out, then logged in on the spot: nothing came from the
  // server, so the client asks for it (the API is the real gate).
  const allowed = access === 'ok' || !!user?.canManageAdventures;
  const denied = access === 'denied' || (!!user && !user.canManageAdventures);
  const canWrite =
    serverCanWrite ||
    (access === 'anonymous' && typeof user?.forumUserId === 'number');

  const [status, setStatusState] = useState<AdventureStatusFilter>(
    DEFAULT_ADVENTURE_PARAMS.status
  );
  const [xp, setXpState] = useState<AdventureXpFilter>(
    DEFAULT_ADVENTURE_PARAMS.xp
  );
  const [sort, setSortState] = useState<AdventureSort>(
    DEFAULT_ADVENTURE_PARAMS.sort
  );
  const [page, setPage] = useState(DEFAULT_ADVENTURE_PARAMS.page);
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [list, setList] = useState<IAdventureList | null>(initialList);
  const [settled, setSettled] = useState<{
    key: string;
    error: boolean;
  } | null>(
    initialList
      ? { key: keyOf(DEFAULT_ADVENTURE_PARAMS, 0), error: false }
      : null
  );
  const [narrators, setNarrators] = useState<INarratorOption[]>(
    initialNarrators ?? []
  );
  const [createOpen, setCreateOpen] = useState(false);

  const params: IAdventureListParams = {
    q: appliedQuery,
    status,
    xp,
    sort,
    page,
  };
  const key = keyOf(params, attempt);
  const servedKey = useRef<string | null>(
    initialList ? keyOf(DEFAULT_ADVENTURE_PARAMS, 0) : null
  );

  // Typing waits a beat before asking the server, and goes back to page 1.
  useEffect(() => {
    const next = query.trim();
    if (next === appliedQuery) return;
    const timer = setTimeout(() => {
      setAppliedQuery(next);
      setPage(1);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, appliedQuery]);

  useEffect(() => {
    if (!allowed || servedKey.current === key) return;
    const controller = new AbortController();
    const requested: IAdventureListParams = {
      q: appliedQuery,
      status,
      xp,
      sort,
      page,
    };
    fetchAdventureList(requested, controller.signal)
      .then((next) => {
        if (controller.signal.aborted) return;
        servedKey.current = key;
        // The page vanished (last row deleted elsewhere): step back to the last.
        if (next.items.length === 0 && next.total > 0 && page > 1) {
          setPage(Math.max(1, Math.ceil(next.total / next.limit)));
          return;
        }
        setList(next);
        setSettled({ key, error: false });
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setSettled({ key, error: true });
      });
    return () => controller.abort();
  }, [allowed, key, appliedQuery, status, xp, sort, page]);

  useEffect(() => {
    if (!allowed || narrators.length > 0) return;
    const controller = new AbortController();
    fetchNarrators(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setNarrators(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [allowed, narrators.length]);

  const isCurrent = settled?.key === key;
  const phase: AdventureAdminPhase = denied
    ? 'denied'
    : isCurrent && settled.error
      ? 'error'
      : list
        ? 'ready'
        : 'loading';
  // A newer request is in flight: the old rows stay (dimmed) so nothing jumps.
  const refreshing = phase === 'ready' && !isCurrent;

  const setStatus = (next: AdventureStatusFilter) => {
    setStatusState(next);
    setPage(1);
  };
  // Pressing the active XP filter again turns it off.
  const toggleXp = (next: Exclude<AdventureXpFilter, 'all'>) => {
    setXpState((current) => (current === next ? 'all' : next));
    setPage(1);
  };
  const setSort = (next: AdventureSort) => {
    setSortState(next);
    setPage(1);
  };
  const clearFilters = () => {
    setQuery('');
    setAppliedQuery('');
    setStatusState('all');
    setXpState('all');
    setPage(1);
  };

  return {
    phase,
    refreshing,
    list,
    narrators,
    canWrite,
    filters: { status, xp, sort, query, applied: appliedQuery, page },
    setStatus,
    toggleXp,
    setSort,
    setQuery,
    setPage,
    clearFilters,
    retry: () => setAttempt((value) => value + 1),
    createOpen,
    openCreate: () => setCreateOpen(true),
    closeCreate: () => setCreateOpen(false),
  };
};
