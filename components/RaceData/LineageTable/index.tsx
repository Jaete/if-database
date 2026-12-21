'use client';

import type { IRaceLineage } from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import RaceTable from '../../RaceTable';
import LineageTableHandles from './handles';

interface IProps {
  lineages: IRaceLineage[];
}

export const lineageKey = (name: string) =>
  name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** As linhagens dracônicas: amostra de cor, afinidade elemental e coloração. */
const LineageTable = ({ lineages }: IProps) => {
  const handles = useCssHandles(LineageTableHandles);

  return (
    <RaceTable
      label="Linhagens dracônicas"
      head={['Linhagem', 'Afinidade elemental', 'Coloração predominante']}
      rows={lineages.map((l) => ({
        key: l.name,
        cells: [
          <span key="n" className={handles.raceScaleName}>
            <span
              className={handles.raceScale}
              data-lineage={lineageKey(l.name)}
              aria-hidden="true"
            />
            {l.name}
          </span>,
          l.element,
          l.color,
        ],
      }))}
      widths={['30%', '28%', undefined]}
    />
  );
};

export default LineageTable;
