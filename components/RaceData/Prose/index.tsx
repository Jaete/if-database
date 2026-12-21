'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { paragraphs } from '../fields';
import ProseHandles from './handles';

interface IProps {
  text: string;
  /** Capitular no primeiro parágrafo. */
  first?: boolean;
}

/** Texto corrido de uma seção: parágrafos separados por linha em branco. */
const Prose = ({ text, first }: IProps) => {
  const handles = useCssHandles(ProseHandles);
  return (
    <div
      className={`${handles.raceProse}${
        first ? ` ${applyModifiers(handles.raceProse, 'first')}` : ''
      }`}
    >
      {paragraphs(text).map((p) => (
        <p key={p}>{p}</p>
      ))}
    </div>
  );
};

export default Prose;
