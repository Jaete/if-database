'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { ICategoryView, IShopView } from '@/lib/itemCatalog';
import {
  warningGroupsOf,
  type CsvMode,
  type ICsvResponse,
  type ICsvTotals,
  type ISingleRow,
} from '../csvFlow';
import type { CsvBanner, CsvSection } from '../useCsvImport';
import Columns from './Columns';
import Items from './Items';
import One from './One';
import Summary from './Summary';
import Warnings from './Warnings';
import CsvReviewHandles from './handles';

interface IProps {
  mode: CsvMode;
  preview: ICsvResponse;
  totals: ICsvTotals;
  catalog: ICategoryView[];
  shops: IShopView[];
  row: ISingleRow | null;
  banner: CsvBanner;
  section: CsvSection;
  onSection: (section: CsvSection) => void;
  showUnchanged: boolean;
  onShowUnchanged: (show: boolean) => void;
  onCategories: () => void;
}

const SECTIONS: { id: CsvSection; label: string }[] = [
  { id: 'summary', label: 'Resumo' },
  { id: 'items', label: 'Itens' },
  { id: 'columns', label: 'Colunas' },
  { id: 'warnings', label: 'Avisos' },
];

/** Revisar: uma tela só para um item; Resumo/Itens/Colunas/Avisos para vários. */
const CsvReview = ({
  mode,
  preview,
  totals,
  catalog,
  shops,
  row,
  banner,
  section,
  onSection,
  showUnchanged,
  onShowUnchanged,
  onCategories,
}: IProps) => {
  const handles = useCssHandles(CsvReviewHandles);
  const { report } = preview;

  if (mode === 'single') {
    return (
      <div className={handles.itemImpRevBody}>
        <One
          report={report}
          category={
            catalog.find((c) => c.key === report.categories[0]?.key) ?? null
          }
          shops={shops}
          row={row}
          banner={banner}
        />
      </div>
    );
  }

  const counts: Record<CsvSection, number | null> = {
    summary: null,
    items: totals.created + totals.updated,
    columns: report.categories.length,
    warnings: totals.warnings,
  };

  return (
    <div className={handles.itemImpRev}>
      <nav className={handles.itemImpRevNav} aria-label="Seções da revisão">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-current={section === s.id ? 'true' : undefined}
            onClick={() => onSection(s.id)}
          >
            <span>
              {s.label}
              {s.id === 'warnings' && totals.warnings > 0 && (
                <span className={handles.itemImpRevDot} aria-hidden="true" />
              )}
            </span>
            {counts[s.id] !== null && (
              <b className={handles.itemImpRevCount}>{counts[s.id]}</b>
            )}
          </button>
        ))}
      </nav>
      <div className={handles.itemImpRevBody}>
        {section === 'summary' && (
          <Summary
            report={report}
            totals={totals}
            shops={shops}
            banner={banner}
            onItems={() => onSection('items')}
            onWarnings={() => onSection('warnings')}
            onCategories={onCategories}
          />
        )}
        {section === 'items' && (
          <Items
            categories={report.categories}
            catalog={catalog}
            shops={shops}
            showUnchanged={showUnchanged}
            onShowUnchanged={onShowUnchanged}
          />
        )}
        {section === 'columns' && (
          <Columns categories={report.categories} shops={shops} />
        )}
        {section === 'warnings' && (
          <Warnings groups={warningGroupsOf(report)} />
        )}
      </div>
    </div>
  );
};

export default CsvReview;
