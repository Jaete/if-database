import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import HeritageTagHandles from './handles';
import '@/styles/components/heritageTag.scss';

interface IProps {
  tone?: 'neutral' | 'accent' | 'warning' | 'review';
  children: ReactNode;
}

/** Where a racial trait came from, or what keeps it from working. */
const HeritageTag = ({ tone = 'neutral', children }: IProps) => {
  const handles = useCssHandles(HeritageTagHandles);
  return (
    <span
      className={`${handles.heritageTag} ${applyModifiers(handles.heritageTag, tone)}`}
    >
      {children}
    </span>
  );
};

export default HeritageTag;
