'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import Skeleton, { SkeletonStatus } from '../../Skeleton';
import AlertSettingsHandles from '../handles';
import AlertSkeletonHandles from './handles';
import '@/styles/components/alertGate.scss';

const SECTIONS = [
  { title: 'Onde receber', rows: [38, 34] },
  { title: 'Quais avisos você recebe', rows: [22, 28, 18, 20] },
];

const AlertSkeleton = () => {
  const handles = useCssHandles(AlertSkeletonHandles);
  const shared = useCssHandles(AlertSettingsHandles);
  const section = ({ title, rows }: (typeof SECTIONS)[number]) => (
    <div key={title} className={shared.avSection}>
      <h2 className={shared.avHeading}>{title}</h2>
      <div className={shared.avBox}>
        {rows.map((size, i) => (
          <div key={i} className={handles.avSkeletonRow}>
            <Skeleton>{'x'.repeat(size)}</Skeleton>
          </div>
        ))}
      </div>
    </div>
  );

  return (
    <>
      <SkeletonStatus>Carregando seus avisos</SkeletonStatus>
      <div className={shared.avGrid} aria-hidden="true">
        <div className={shared.avMain}>{SECTIONS.map(section)}</div>
        <div className={shared.avAside}>
          {section({ title: 'Avisos por aventura', rows: [20, 20] })}
        </div>
      </div>
    </>
  );
};

export default AlertSkeleton;
