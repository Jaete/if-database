'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import Skeleton, { SkeletonStatus } from '../../Skeleton';
import AdventureAdminDetailHandles from '../handles';
import '@/styles/components/adventureAdminDetail.scss';

/** Placeholder of the detail while the adventure is on its way. */
const DetailSkeleton = () => {
  const handles = useCssHandles(AdventureAdminDetailHandles);
  return (
    <div className={handles.adventureDetail} aria-busy="true">
      <SkeletonStatus>Carregando aventura…</SkeletonStatus>
      <header className={handles.adventureDetailGhostHeader}>
        <h1 className={handles.adventureDetailGhostTitle}>
          <Skeleton>Nome de uma aventura</Skeleton>
        </h1>
        <p>
          <Skeleton>Narrador · 0 personagens · iniciada em 00/00/0000</Skeleton>
        </p>
      </header>
    </div>
  );
};

export default DetailSkeleton;
