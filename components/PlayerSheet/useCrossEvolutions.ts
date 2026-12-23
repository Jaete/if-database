'use client';

import { useCallback, useEffect, useState } from 'react';
import type { ICrossEvolutionPublic } from '@/lib/crossEvolution';
import { useEditing } from './EditingContext';

// One request per page, shared by every panel that asks.
let request: Promise<ICrossEvolutionPublic[]> | null = null;

const load = () => {
  request ??= fetch('/api/embed/cross-evolutions').then((res) => {
    if (!res.ok) throw new Error(String(res.status));
    return res.json() as Promise<ICrossEvolutionPublic[]>;
  });
  return request.catch((error) => {
    request = null;
    throw error;
  });
};

/** The evolutions that exist, fetched only for the staff editing a sheet. */
export const useCrossEvolutions = (enabled: boolean) => {
  const [list, setList] = useState<ICrossEvolutionPublic[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    load().then(
      (next) => {
        if (!alive) return;
        setList(next);
        setFailed(false);
      },
      () => alive && setFailed(true)
    );
    return () => {
      alive = false;
    };
  }, [enabled, attempt]);

  const retry = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  return { list, failed, retry };
};

/** The sheet's evolution as saved and as the staff's draft leaves it. */
export const useEvolutionDraft = () => {
  const { read, isFieldDirty } = useEditing();
  const saved = read<string>('evolution.slug') ?? null;
  const dirty = isFieldDirty('crossEvolution');
  const current = dirty
    ? (read<string | null>('crossEvolution') ?? null)
    : saved;
  return { saved, current, dirty };
};
