'use client';

import { useCssHandles } from '@/hooks/useCssHandles';

import PortalSectionHeadingHandles from './handles';

interface IProps {
  icon: string;
  title: string;
  action: string;
  color: 'slate' | 'oxblood' | 'forest';
  onAction: () => void;
}

const SectionHeading = ({ icon, title, action, color, onAction }: IProps) => {
  const handles = useCssHandles(PortalSectionHeadingHandles);

  return (
    <div className={handles.portalHeading}>
      <h2
        className={`${handles.portalHeadingTitle} ${handles.portalHeadingTitle}--${color}`}
      >
        <span className={handles.portalHeadingIcon} aria-hidden="true">
          {icon}
        </span>
        {title}
      </h2>
      <button
        type="button"
        className={handles.portalHeadingAction}
        onClick={onAction}
      >
        {action}
      </button>
    </div>
  );
};

export default SectionHeading;
