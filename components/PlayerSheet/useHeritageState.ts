'use client';

import { useCallback, useEffect, useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { ISheetHeritage } from '@/lib/hybrid/heritage';
import type { ISpeedSpec } from '@/lib/raceRules';

export interface IHeritageState {
  /** `off`: not a point-based mixed sheet, or the viewer is a visitor. */
  status: 'off' | 'loading' | 'ready' | 'failed';
  heritage: ISheetHeritage | null;
  /** Staff only: the speed it set on a sheet without `heritage`. */
  staffSpeed?: ISpeedSpec | null;
  /** Staff only: that read failed on a sheet that is not a point-based mix. */
  speedFailed?: boolean;
  retry: () => void;
}

/**
 * Points, warnings and inert traits of the SAVED sheet: the page read is
 * public and has none of them. Read again after each save.
 */
export const useHeritageState = ({
  player,
  identified,
  access,
  accessReady,
  accessFailed,
  retryAccess,
}: {
  player: IPublicPlayer;
  identified: boolean;
  access: { isStaff: boolean; isOwner: boolean };
  accessReady: boolean;
  accessFailed: boolean;
  retryAccess: () => void;
}): IHeritageState => {
  const id = String(player._id);
  const pointBased = !!player.lineage?.pointBased;
  // The staff reads any sheet: a set speed outlives the mix.
  const enabled =
    identified && (access.isStaff || (pointBased && access.isOwner));

  const [attempt, setAttempt] = useState(0);
  const key = `${id}:${String(player.updatedAt)}:${attempt}`;
  const [answer, setAnswer] = useState<{
    key: string;
    heritage: ISheetHeritage | null;
    staffSpeed?: ISpeedSpec | null;
    failed: boolean;
  } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    fetch(`/api/embed/players/${id}/heritage`, {
      signal: AbortSignal.timeout(60000),
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error())))
      .then(
        (data: {
          heritage: ISheetHeritage | null;
          staffSpeed?: ISpeedSpec | null;
        }) => {
          if (alive) setAnswer({ key, ...data, failed: false });
        }
      )
      .catch(() => {
        if (alive) setAnswer({ key, heritage: null, failed: true });
      });
    return () => {
      alive = false;
    };
  }, [id, enabled, key]);

  const retry = useCallback(() => {
    if (accessFailed) retryAccess();
    setAttempt((n) => n + 1);
  }, [accessFailed, retryAccess]);

  const current = enabled && answer?.key === key ? answer : null;
  const status: IHeritageState['status'] =
    !pointBased || !identified
      ? 'off'
      : accessFailed || current?.failed
        ? 'failed'
        : !accessReady || (enabled && !current)
          ? 'loading'
          : current?.heritage
            ? 'ready'
            : 'off';

  return {
    status,
    heritage: current?.heritage ?? null,
    staffSpeed: current?.staffSpeed,
    speedFailed: !pointBased && !!current?.failed,
    retry,
  };
};
