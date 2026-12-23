'use client';

import { useEffect, useState } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IOriginView } from '@/lib/crossEvolution';
import { useLevelUp } from '../../LevelUpContext';

/**
 * A refusal is left out of the sheet read: the owner and the staff ask for it
 * apart. Returns the sentence to show, or null.
 */
export const useRefusedEvolution = (player: IPublicPlayer) => {
  const { access } = useLevelUp();
  const [found, setFound] = useState<{ key: string; text: string } | null>(
    null
  );
  const ask =
    (access.isOwner || access.isStaff) &&
    !!player.originCity &&
    !player.evolution;
  const key = `${player._id}:${String(player.updatedAt ?? '')}`;

  useEffect(() => {
    if (!ask) return;
    let alive = true;
    fetch(`/api/embed/players/${player._id}/draft/evolution`)
      .then((res) => (res.ok ? (res.json() as Promise<IOriginView>) : null))
      .then((view) => {
        if (!alive || view?.decision?.status !== 'refused') return;
        const name =
          view.decision.evolution?.name ?? view.offer?.evolution.name ?? '';
        const what =
          view.decision.by === 'staff'
            ? `Evolução ${name}`.trim() + ' removida pela staff.'
            : `Evolução ${name}`.trim() + ' recusada.';
        setFound({ key, text: `${what} Só você e a staff veem.` });
      })
      // The note is extra: without it the sheet reads the same.
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [ask, key, player._id]);

  return ask && found?.key === key ? found.text : null;
};
