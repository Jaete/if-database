'use client';

import type { ReactNode } from 'react';

import { useCssHandles } from '@/hooks/useCssHandles';

import PortalSectionHeadingHandles from './handles';

interface IProps {
  // DOM id of the title (the block names it in aria-labelledby).
  id: string;
  // Icon and "Ver todas" are optional: Guide/Regions in a pair use a bare strip.
  icon?: string;
  title: string;
  action?: string;
  // Plain note on the right (e.g. "atualizado às 14:32"); not interactive.
  meta?: ReactNode;
  color: 'slate' | 'oxblood' | 'forest';
  onAction?: () => void;
}

const SectionHeading = ({
  id,
  icon,
  title,
  action,
  meta,
  color,
  onAction,
}: IProps) => {
  const handles = useCssHandles(PortalSectionHeadingHandles);

  return (
    <div className={handles.portalHeading}>
      <h2
        id={id}
        className={`${handles.portalHeadingTitle} ${handles.portalHeadingTitle}--${color}`}
      >
        {icon && (
          <span className={handles.portalHeadingIcon} aria-hidden="true">
            {icon}
          </span>
        )}
        {title}
      </h2>
      {meta && <p className={handles.portalHeadingMeta}>{meta}</p>}
      {action && (
        <button
          type="button"
          className={handles.portalHeadingAction}
          onClick={onAction}
        >
          {action}
        </button>
      )}
    </div>
  );
};

export default SectionHeading;
