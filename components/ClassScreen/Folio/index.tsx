'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { useFolio, type IFolioOptions } from './useFolio';
import FolioHandles from './handles';
import '@/styles/components/classFolio.scss';

interface IProps extends Partial<IFolioOptions> {
  children: ReactNode;
  /** Extra handle of the owner, on the flowing text. */
  className?: string;
  /** When it changes, turns to the page of the current item. */
  reveal?: number;
}

const MAX_NUMBERS = 8;

/** The one piece that splits content into pages instead of scrolling. */
const Folio = ({
  children,
  className,
  min = 330,
  max = 9,
  gap = 28,
  densities,
  fit,
  reveal,
}: IProps) => {
  const handles = useCssHandles(FolioHandles);
  const {
    rootRef,
    viewRef,
    flowRef,
    pagerRef,
    pages,
    page,
    turn,
    onWheel,
    onFocus,
  } = useFolio({ min, max, gap, densities, fit, reveal });
  const last = page >= pages.count - 1;
  const next = pages.names[page + 1];
  // Many pages: only the numbers around the current one, in one row.
  const shown = Math.min(
    pages.count,
    pages.tiny ? 2 : pages.narrow ? 4 : MAX_NUMBERS
  );
  const from = Math.max(
    0,
    Math.min(page - Math.floor(shown / 2), pages.count - shown)
  );

  return (
    <div
      ref={rootRef}
      className={`${handles.csFolio}${
        fit ? ` ${applyModifiers(handles.csFolio, 'fit')}` : ''
      }`}
      data-pages={pages.count > 1 ? pages.count : undefined}
      onWheel={onWheel}
      onFocus={onFocus}
    >
      <div ref={viewRef} className={handles.csFolioView}>
        <div
          ref={flowRef}
          className={
            className
              ? `${handles.csFolioFlow} ${className}`
              : handles.csFolioFlow
          }
        >
          {children}
        </div>
      </div>
      <div ref={pagerRef} className={handles.csFolioPager} hidden>
        {pages.count > 1 && (
          <>
            <div
              className={handles.csFolioNums}
              role="group"
              aria-label="Páginas"
            >
              {Array.from({ length: shown }, (_, n) => from + n).map((i) => (
                <button
                  key={i}
                  type="button"
                  className={handles.csFolioNum}
                  aria-current={i === page ? 'page' : undefined}
                  aria-label={`Página ${i + 1} de ${pages.count}`}
                  onClick={() => turn(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={handles.csFolioNext}
              onClick={() => turn(last ? 0 : page + 1)}
            >
              {last ? (
                `‹ ${pages.narrow ? 'Do começo' : 'Voltar à primeira página'}`
              ) : (
                <>
                  {pages.narrow ? 'Continua' : 'Próxima página'}
                  {!pages.narrow && next && (
                    <>
                      : <b>{next}</b>
                    </>
                  )}{' '}
                  ›
                </>
              )}
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default Folio;
