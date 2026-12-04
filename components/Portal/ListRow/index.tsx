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
  // Shown in place of the thumbnail when there is no image.
  symbol?: string;
  status?: string;
  time?: string;
  // When set, the row is a plain link (no dialog).
  link?: { href: string; target?: string; rel?: string };
  onSelect: () => void;
}

const ListRow = ({
  variant,
  title,
  summary,
  thumb,
  symbol,
  status,
  time,
  link,
  onSelect,
}: IProps) => {
  const handles = useCssHandles(PortalListRowHandles);

  const className = `${handles.portalRow} ${handles.portalRow}--${variant}`;
  const content = (
    <>
      {thumb && (
        <span
          className={handles.portalRowThumb}
          style={
            { '--image': `url(${JSON.stringify(thumb)})` } as CSSProperties
          }
        />
      )}
      {!thumb && symbol && variant !== 'compact' && (
        <span className={handles.portalRowSymbol} aria-hidden="true">
          {symbol}
        </span>
      )}
      <span className={handles.portalRowCaption}>
        {status && <span className={handles.portalRowStatus}>{status}</span>}
        <strong className={handles.portalRowTitle}>{title}</strong>
        <small className={handles.portalRowSummary}>{summary}</small>
      </span>
      {time && <time className={handles.portalRowTime}>{time}</time>}
    </>
  );

  if (link) {
    return (
      <a
        className={className}
        href={link.href}
        target={link.target}
        rel={link.rel}
      >
        {content}
      </a>
    );
  }

  return (
    <button type="button" className={className} onClick={onSelect}>
      {content}
    </button>
  );
};

export default ListRow;
