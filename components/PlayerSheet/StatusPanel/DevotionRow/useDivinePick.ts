'use client';

import { useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import { useLevelUp } from '../../LevelUpContext';

/** Saves the proficiency of the deity's "X ou Y" trait, outside the draft. */
export const useDivinePick = (player: IPublicPlayer) => {
  const { access, absorb } = useLevelUp();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const choose = async (skill: string) => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch(
        `/api/embed/players/${String(player._id)}/divine-pick`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ skill }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error);
      absorb(data);
    } catch (e) {
      setError(
        e instanceof Error && e.message
          ? e.message
          : 'Não foi possível salvar a escolha.'
      );
    } finally {
      setBusy(false);
    }
  };

  return { ...access, busy, error, choose };
};
