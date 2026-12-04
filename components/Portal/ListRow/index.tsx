'use client';

import type { CSSProperties } from 'react';

import { useCssHandles } from '@/hooks/useCssHandles';

import PortalListRowHandles from './handles';

interface IProps {
  // quest/news: fixed height with clamped text; compact: dialog index rows.
  variant: 'quest' | 'news' | 'compact';
  title: string;
  summary: string;
  thumb?: string;
  status?: string;
  time?: string;
  onSelect: () => void;
}

const ListRow = ({
  variant,
  title,
  summary,
  thumb,
  status,
  time,
  onSelect,
}: IProps) => {
  const handles = useCssHandles(PortalListRowHandles);

  return (
    <button
      type="button"
      className={`${handles.portalRow} ${handles.portalRow}--${variant}`}
      onClick={onSelect}
    >
      {thumb && (
        <span
          className={handles.portalRowThumb}
          style={
            { '--image': `url(${JSON.stringify(thumb)})` } as CSSProperties
          }
        />
      )}
      <span className={handles.portalRowCaption}>
        {status && <span className={handles.portalRowStatus}>{status}</span>}
        <strong className={handles.portalRowTitle}>{title}</strong>
        <small className={handles.portalRowSummary}>{summary}</small>
      </span>
      {time && <time className={handles.portalRowTime}>{time}</time>}
    </button>
  );
};

export default ListRow;
