'use client';

import type { ReactNode } from 'react';

import { useCssHandles } from '@/hooks/useCssHandles';

import PortalCenterTitleHandles from './handles';

interface IProps {
  id: string;
  variant: 'journey' | 'world';
  children: ReactNode;
}

const CenterTitle = ({ id, variant, children }: IProps) => {
  const handles = useCssHandles(PortalCenterTitleHandles);

  return (
    <h2
      id={id}
      className={`${handles.portalCenterTitle} ${handles.portalCenterTitle}--${variant}`}
    >
      <span className={handles.portalCenterTitleText}>{children}</span>
    </h2>
  );
};

export default CenterTitle;
