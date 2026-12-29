'use client';

import { useEffect, useState } from 'react';
import type { ISummonView } from '@/db/summons/summon';
import { requestJson } from '../usePlayerSummons';

/** The catalog, drafts included for staff. Loads only when `enabled`. */
export const useSpecies = (enabled: boolean) => {
  const [species, setSpecies] = useState<ISummonView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let current = true;
    requestJson<ISummonView[]>(
      '/api/summons',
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
  }, [enabled, attempt]);

  return {
    species,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
  };
};
