'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  IKitArchetypeOption,
  IKitPicksView,
  IKitPlanChoice,
  IKitTechniqueState,
} from '@/lib/levelUp';
import type { ISheetPending } from '@/lib/classRules/types';
import type { IClassViewPower } from '@/lib/classView/types';
import type { IClassPicks } from '@/db/players/player.d';

/** `getKitPending`: what the owner still has to decide. */
export interface IKitPending extends IKitPicksView {
  level: number;
  updatedAt?: string;
  pendings: ISheetPending[];
  gone: number[];
  manaByRule: number | null;
}

/** `getKitStaffOptions`: everything, for the staff edit. */
export interface IKitStaffOptions {
  level: number;
  archetypeId: string | null;
  picks: IClassPicks;
  slots: number[];
  powers: IClassViewPower[];
  bySlot: Record<number, IKitTechniqueState[]>;
  archetypes: IKitArchetypeOption[];
  choices: IKitPlanChoice[];
  manaByRule: number | null;
}

/** Reads the picks of a class 2.0 sheet, as seen with `archetype`. */
export const useKitPicks = <T>(
  playerId: string,
  staff: boolean,
  archetype: string | null
) => {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    const query = new URLSearchParams({
      ...(staff ? { view: 'staff' } : {}),
      ...(archetype ? { archetype } : {}),
    });
    fetch(`/api/embed/players/${playerId}/picks?${query}`)
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        const found = staff ? body.staff : body.kit;
        if (!res.ok || !found) {
          throw new Error(body?.error ?? 'Não há o que escolher aqui.');
        }
        if (!alive) return;
        setData(found as T);
        setError('');
      })
      .catch((e: unknown) => {
        if (alive) {
          setError(e instanceof Error ? e.message : 'Não foi possível abrir.');
        }
      });
    return () => {
      alive = false;
    };
  }, [playerId, staff, archetype, attempt]);

  return { data, error, reload };
};
