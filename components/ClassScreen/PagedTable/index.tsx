'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useTablePages } from './useTablePages';
import PagedTableHandles from './handles';
import '@/styles/components/classPagedTable.scss';

interface IProps {
  /** One `<table>` with `thead` and `tbody`. */
  children: ReactNode;
  /** Name of the group of pages. */
  label: string;
  /** Label of a page, from its first and last row. */
  pageLabel: (from: number, to: number) => string;
  /** Row that must be on screen. */
  current?: number;
}

/** The whole table, or numbered pages of whole rows: never a cut one. */
const PagedTable = ({ children, label, pageLabel, current = 0 }: IProps) => {
  const handles = useCssHandles(PagedTableHandles);
  const { rootRef, boxRef, pagerRef, ranges, page, show } =
    useTablePages(current);

  return (
    <div ref={rootRef} className={handles.csPaged}>
      <div ref={boxRef} className={handles.csPagedBox}>
        {children}
      </div>
      <div
        ref={pagerRef}
        className={handles.csPagedPager}
        role="group"
        aria-label={label}
        hidden
      >
        {ranges.map(([from, to], i) => (
          <button
            key={from}
            type="button"
            className={handles.csPagedBtn}
            aria-current={i === page ? 'page' : undefined}
            onClick={() => show(i)}
          >
            {pageLabel(from, to - 1)}
          </button>
        ))}
      </div>
    </div>
  );
};

export default PagedTable;
