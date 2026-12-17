'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import Skeleton, { SkeletonStatus } from '../Skeleton';
import AdventureAdminHandles from '../AdventureAdmin/handles';
import AdventureFiltersHandles from '../AdventureAdmin/AdventureFilters/handles';
import AdventureTableHandles from '../AdventureAdmin/AdventureTable/handles';
import AdventureAdminSkeletonHandles from './handles';
import '@/styles/components/adventureAdmin.scss';

const COLUMNS = [
  'Tópico',
  'Narrador',
  'Situação',
  'Grupo',
  'Início',
  'Finalização',
];
const GHOST_ROWS = [0, 1, 2, 3, 4];

/** Skeleton of the adventures page: header, filters and the table's columns. */
const AdventureAdminSkeleton = () => {
  const page = useCssHandles(AdventureAdminHandles);
  const filters = useCssHandles(AdventureFiltersHandles);
  const table = useCssHandles(AdventureTableHandles);
  const own = useCssHandles(AdventureAdminSkeletonHandles);

  return (
    <div className={page.adventureAdmin} aria-busy="true">
      <SkeletonStatus>Carregando aventuras…</SkeletonStatus>
      <header className={page.adventureAdminHeader}>
        <div className={page.adventureAdminHeading}>
          <h1 className={page.adventureAdminTitle}>
            <Skeleton>Aventuras</Skeleton>
          </h1>
          <p className={page.adventureAdminLead}>
            <Skeleton>
              Todas as aventuras do fórum, de todos os narradores.
            </Skeleton>
          </p>
          <p className={page.adventureAdminSummary}>
            <Skeleton>00 em andamento · 00 finalizadas</Skeleton>
          </p>
        </div>
      </header>
      <div
        className={`${filters.adventureFilters} ${own.adventureAdminSkeletonFilters}`}
      >
        <Skeleton>Todas 00 Em andamento 00 Finalizadas 00</Skeleton>
      </div>
      <div className={table.adventureTableScroll}>
        <table className={table.adventureTable}>
          <thead>
            <tr>
              {COLUMNS.map((name) => (
                <th key={name} scope="col" className={table.adventureTableHead}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {GHOST_ROWS.map((row) => (
              <tr key={row} className={table.adventureTableRow}>
                {COLUMNS.map((name) => (
                  <td key={name} className={table.adventureTableCell}>
                    <Skeleton>Carregando</Skeleton>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default AdventureAdminSkeleton;
