'use client';

import { useCallback, useEffect, useState } from 'react';
import type ISpell from '@/db/spells/spell.d';

/** Shared by the tab and the layer: one download per page load. */
let cache: ISpell[] | null = null;
let pending: Promise<ISpell[]> | null = null;

const load = () => {
  pending ??= fetch('/api/spells', { signal: AbortSignal.timeout(60000) })
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
    .then((list: ISpell[]) => (cache = list))
    .finally(() => {
      pending = null;
    });
  return pending;
};

export const useGrimoire = (enabled: boolean) => {
  const [spells, setSpells] = useState<ISpell[] | null>(cache);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    load()
      .then((list) => active && setSpells(list))
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [enabled, attempt]);

  const reload = useCallback(() => {
    setFailed(false);
    setAttempt((n) => n + 1);
  }, []);

  return { spells, failed, reload };
};
