'use client';

import { useId } from 'react';
import { createPortal } from 'react-dom';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useTerm } from './useTerm';
import TermHandles from './handles';
import '@/styles/components/glossaryTerm.scss';

interface IProps {
  term: string;
  meaning: string;
}

/**
 * One abbreviation with its meaning. The tooltip goes to the body: inside the
 * text it would be clipped, and a folio would measure its pages again.
 */
const Term = ({ term, meaning }: IProps) => {
  const handles = useCssHandles(TermHandles);
  const id = useId();
  const { termRef, tipRef, shown, term: events, tip } = useTerm();

  return (
    <>
      {/* Not a span: the screens style their own spans. */}
      <dfn
        ref={termRef}
        className={handles.glTerm}
        role="button"
        tabIndex={0}
        aria-describedby={shown ? id : undefined}
        {...events}
      >
        {term}
      </dfn>
      {shown &&
        createPortal(
          <span
            ref={tipRef}
            id={id}
            className={handles.glTip}
            role="tooltip"
            popover="manual"
            // The screens leave Escape and the arrows to whatever is open.
            data-dd-open=""
            {...tip}
          >
            {meaning}
          </span>,
          document.body
        )}
    </>
  );
};

export default Term;
