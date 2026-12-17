'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ChevronLeftIcon, ChevronRightIcon } from '../../Icons';
import AdventurePaginationHandles from './handles';

interface IProps {
  page: number;
  limit: number;
  total: number;
  /** Rows on this page. */
  shown: number;
  onPage: (page: number) => void;
}

/** Page numbers to show: the ends and the neighbours of the current page. */
const visiblePages = (page: number, pages: number): (number | null)[] => {
  const wanted = new Set(
    [1, 2, page - 1, page, page + 1, pages - 1, pages].filter(
      (n) => n >= 1 && n <= pages
    )
  );
  const sorted = [...wanted].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, index) => {
    if (index > 0 && n - sorted[index - 1] > 1) out.push(null);
    out.push(n);
  });
  return out;
};

const AdventurePagination = ({ page, limit, total, shown, onPage }: IProps) => {
  const handles = useCssHandles(AdventurePaginationHandles);
  const pages = Math.max(1, Math.ceil(total / limit));
  const from = (page - 1) * limit + 1;

  return (
    <nav className={handles.adventurePagination} aria-label="Páginas">
      <span className={handles.adventurePaginationInfo}>
        Mostrando{' '}
        <b>
          {from}–{from + shown - 1}
        </b>{' '}
        de <b>{total}</b>
      </span>
      {pages > 1 && (
        <span className={handles.adventurePaginationNumbers}>
          <button
            type="button"
            className={handles.adventurePaginationButton}
            disabled={page <= 1}
            aria-label="Página anterior"
            onClick={() => onPage(page - 1)}
          >
            <ChevronLeftIcon />
          </button>
          {visiblePages(page, pages).map((n, index) =>
            n === null ? (
              <span
                key={`gap-${index}`}
                className={handles.adventurePaginationGap}
                aria-hidden="true"
              >
                …
              </span>
            ) : (
              <button
                key={n}
                type="button"
                className={handles.adventurePaginationButton}
                aria-label={`Página ${n}`}
                aria-current={n === page ? 'page' : undefined}
                onClick={() => onPage(n)}
              >
                {n}
              </button>
            )
          )}
          <button
            type="button"
            className={handles.adventurePaginationButton}
            disabled={page >= pages}
            aria-label="Próxima página"
            onClick={() => onPage(page + 1)}
          >
            <ChevronRightIcon />
          </button>
        </span>
      )}
    </nav>
  );
};

export default AdventurePagination;
