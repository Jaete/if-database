'use client';

import { useEffect, useState } from 'react';
import { fetchCandidates, type ICandidate } from '@/lib/adventureAdminClient';

const DEBOUNCE_MS = 300;

interface IOptions {
  topicId: number;
  /** Changes after every write: the list is asked for again. */
  version: number;
}

/** Search box + the server's candidate sheets for it (debounced, abortable). */
export const useCandidatePicker = ({ topicId, version }: IOptions) => {
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    key: string;
    items: ICandidate[] | null;
  } | null>(null);

  useEffect(() => {
    const next = query.trim();
    if (next === applied) return;
    const timer = setTimeout(() => setApplied(next), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, applied]);

  const key = JSON.stringify([applied, version, attempt]);
  useEffect(() => {
    const controller = new AbortController();
    fetchCandidates(topicId, applied, controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setResult({ key, items });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ key, items: null });
      });
    return () => controller.abort();
  }, [topicId, applied, key]);

  const settled = result?.key === key;
  return {
    query,
    setQuery,
    applied,
    // Old rows stay while a newer answer is on its way, so nothing jumps.
    items: result ? result.items : undefined,
    loading: !settled,
    failed: settled && result.items === null,
    retry: () => setAttempt((value) => value + 1),
  };
};
