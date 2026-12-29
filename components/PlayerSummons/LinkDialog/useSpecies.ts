'use client';

import { useEffect, useState } from 'react';
import type { ISummonView, TUse } from '@/db/summons/summon';
import { requestJson } from '../usePlayerSummons';

const CATALOGS: Record<TUse, string> = {
  summon: '/api/summons',
  animal: '/api/animals',
};

/** The catalog of one use, drafts included for staff. Loads only when `enabled`. */
export const useSpecies = (use: TUse, enabled: boolean) => {
  const [species, setSpecies] = useState<ISummonView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    requestJson<ISummonView[]>(
      CATALOGS[use],
      'Não foi possível carregar as espécies.'
    ).then(
      (data) => {
        if (current) {
          setSpecies(
            [...data].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
          );
        }
      },
      () => {
        if (current) setFailed(true);
      }
    );
    return () => {
      current = false;
    };
  }, [use, enabled, attempt]);

  return {
    species,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
};
