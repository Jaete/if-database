'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { ChevronDownIcon } from '@/components/Icons';
import DetailsHandles from './handles';

interface IProps {
  label: string;
  children: React.ReactNode;
}

const Details = ({ label, children }: IProps) => {
  const handles = useCssHandles(DetailsHandles);

  return (
    <details className={handles.summonDetails}>
      <summary>
        {label}
        <ChevronDownIcon />
      </summary>
      <p className={handles.summonDetailsText}>{children}</p>
    </details>
  );
};

export default Details;
