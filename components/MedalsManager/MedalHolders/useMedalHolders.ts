'use client';

import { useCallback, useEffect, useState } from 'react';
import type { IMedalAccount } from '@/lib/medal';
import { MEDAL_GRANT_MAX } from '@/lib/medal';
import { medalRequest } from '@/lib/medalClient';

const DEBOUNCE_MS = 300;
export const MIN_QUERY = 2;

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Não foi possível concluir.';

export function useMedalHolders(
  medalId: string,
  onCount: (id: string, holders: number) => void,
  onNotice: (text: string) => void
) {
  const url = `/api/medals/${medalId}/holders`;
  const [holders, setHolders] = useState<IMedalAccount[] | null>(null);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{
    query: string;
    accounts: IMedalAccount[];
    error: string;
  } | null>(null);
  // Kept apart from the results: the marks survive a new search.
  const [marked, setMarked] = useState<IMedalAccount[]>([]);
  const [retiring, setRetiring] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const apply = useCallback(
    (list: IMedalAccount[]) => {
      setHolders(list);
      onCount(medalId, list.length);
    },
    [medalId, onCount]
  );

  const load = useCallback(() => {
    medalRequest<{ holders: IMedalAccount[] }>(url)
      .then((data) => {
        setError('');
        apply(data.holders);
      })
      .catch((e: unknown) => setError(messageOf(e)));
  }, [url, apply]);

  useEffect(load, [load]);

  const text = query.trim();
  useEffect(() => {
    if (text.length < MIN_QUERY) return;
    let alive = true;
    const timer = setTimeout(() => {
      medalRequest<{ accounts: IMedalAccount[] }>(
        `/api/medals/accounts?q=${encodeURIComponent(text)}`
      )
        .then(({ accounts }) => {
          if (alive) setResult({ query: text, accounts, error: '' });
        })
        .catch((e: unknown) => {
          if (alive) {
            setResult({ query: text, accounts: [], error: messageOf(e) });
          }
        });
    }, DEBOUNCE_MS);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [text]);

  const toggle = (account: IMedalAccount) =>
    setMarked((list) =>
      list.some((a) => a.forumUserId === account.forumUserId)
        ? list.filter((a) => a.forumUserId !== account.forumUserId)
        : [...list, account].slice(0, MEDAL_GRANT_MAX)
    );

  const grant = async () => {
    const forumUserIds = marked.map((a) => a.forumUserId);
    setBusy(true);
    setError('');
    try {
      const data = await medalRequest<{ holders: IMedalAccount[] }>(
        url,
        'POST',
        { forumUserIds }
      );
      apply(data.holders);
      setMarked([]);
      setQuery('');
      onNotice(
        forumUserIds.length === 1
          ? 'Medalha concedida a 1 conta.'
          : `Medalha concedida a ${forumUserIds.length} contas.`
      );
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (account: IMedalAccount) => {
    setBusy(true);
    setError('');
    try {
      const data = await medalRequest<{ holders: IMedalAccount[] }>(
        url,
        'DELETE',
        { forumUserId: account.forumUserId }
      );
      apply(data.holders);
      setRetiring(null);
      onNotice(`Medalha retirada de ${account.name}.`);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const short = text.length < MIN_QUERY;
  const current = !short && result?.query === text ? result : null;

  return {
    holders,
    query,
    setQuery,
    short,
    loading: !short && !current,
    found: current?.accounts ?? [],
    searchError: current?.error ?? '',
    marked,
    toggle,
    grant,
    retiring,
    setRetiring,
    revoke,
    busy,
    error,
    retry: load,
  };
}
