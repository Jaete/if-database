'use client';

import { Fragment, type ReactNode } from 'react';
import { splitGlossary } from '@/lib/glossary';
import Term from './Term';

/**
 * A run of text with its terms explained. `seen` is shared by the runs of one
 * block; it is filled as they are built, so call this during the render.
 */
export const glossaryNodes = (text: string, seen?: Set<string>): ReactNode =>
  splitGlossary(text, seen).map((part, i) =>
    part.meaning ? (
      <Term key={i} term={part.text} meaning={part.meaning} />
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    )
  );

interface IProps {
  text: string;
}

/** A short label or value (a chip, a fact) with its terms explained. */
const GlossaryText = ({ text }: IProps) => (
  <>{glossaryNodes(text, new Set())}</>
);

export default GlossaryText;
