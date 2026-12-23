'use client';

import { useEffect, useState } from 'react';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import { hybridPointsOf } from '@/lib/hybrid/rules';
import { isMixedRace } from '@/services/raceTraits.service';
import CatalogLayer from '../CatalogLayer';
import type { ClassicRequest } from '../CatalogLayer/types';
import { loadRaceCatalog } from '../catalogs';
import Session from './Session';
import Shell from './Shell';
import Wait from './Wait';

interface IProps {
  request: ClassicRequest;
  onClose: () => void;
}

/**
 * "Revisar mestiçagem": the point-based mix is reviewed in the builder. While
 * the older rules are the active ones, the codex still does it.
 */
const MixReview = ({ request, onClose }: IProps) => {
  const [catalog, setCatalog] = useState<IRaceCatalogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    loadRaceCatalog()
      .then((races) => {
        if (alive) setCatalog(races);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const mixed = catalog?.find(
    (r) => isMixedRace(r) && hybridPointsOf(r) !== null
  );

  if (catalog && !mixed) {
    return <CatalogLayer request={request} onClose={onClose} />;
  }
  if (catalog && mixed) {
    return (
      <Session
        catalog={catalog}
        mixed={mixed}
        initialPart={request.kind === 'race' ? request.part : undefined}
        onClose={onClose}
      />
    );
  }
  return (
    <Shell onBack={onClose}>
      <Wait
        failed={failed}
        onRetry={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
        onBack={onClose}
      />
    </Shell>
  );
};

export default MixReview;
