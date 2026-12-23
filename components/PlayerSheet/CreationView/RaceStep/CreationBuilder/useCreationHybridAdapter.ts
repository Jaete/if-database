'use client';

import { useCallback } from 'react';
import type { ICitizenRaceChoice } from '@/db/citizens/citizen.d';
import { useCatalogRequest } from '../../../CatalogLayerContext';
import { fetchHeritageRows } from '../../../catalogs';
import type {
  IHybridBuilderAdapter,
  IHybridRows,
} from '../../HybridBuilder/adapter';
import { useStep } from '../../useStep';

/** The builder over the creation draft: every change goes to the server. */
export const useCreationHybridAdapter = (): IHybridBuilderAdapter => {
  const { creation, data, player, d } = useStep();
  const catalog = useCatalogRequest();
  const id = String(player._id);
  const staff = creation.isStaff;

  const fetchRows = useCallback(
    async (origins: string[], granted: string[]) => {
      // The staff filling a sheet also reads other races and the set speed.
      if (staff) return fetchHeritageRows(id, origins, granted);
      const res = await fetch(
        `/api/embed/players/${id}/draft/hybrid?origins=${origins.map(encodeURIComponent).join(',')}`,
        { signal: AbortSignal.timeout(60000) }
      );
      if (!res.ok) throw new Error();
      return (await res.json()) as IHybridRows;
    },
    [id, staff]
  );

  return {
    mixed: d.race!,
    choice: (player.raceChoice ?? {}) as ICitizenRaceChoice,
    racialPicks: data.creation.racialPicks ?? [],
    staffSpeed: data.creation.staffSpeed,
    canEdit: creation.canEdit,
    isStaff: creation.isStaff,
    fetchRows,
    save: ({ choice, racialPicks }) =>
      creation.patch({
        ...(choice ? { fields: { raceChoice: choice } } : {}),
        ...(racialPicks ? { creation: { racialPicks } } : {}),
      }),
    saveSpeed: (speed) =>
      creation.patch({ creation: { staffSpeed: speed ?? {} } }),
    claimRacePick: () => {
      const claim = creation.claimRace();
      return () => creation.raceVersion() === claim;
    },
    openCodex: (read) =>
      catalog.open({ kind: 'race', creation: true, ...(read ? { read } : {}) }),
  };
};
