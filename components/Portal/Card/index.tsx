'use client';

import type { CSSProperties } from 'react';

import type { PortalTone } from '@/db/portal/portal';

import { useCssHandles } from '@/hooks/useCssHandles';

import PortalCardHandles from './handles';

interface IProps {
  variant: 'step' | 'region' | 'profile' | 'event';
  title: string;
  subtitle: string;
  image: string;
  symbol?: string;
  date?: { day: string; month: string };
  // Numbered wax seal in the corner (Guide steps outside the banner).
  seal?: string;
  tone?: PortalTone;
  // Vertical background position (%) of the art.
  focusY?: number;
  onSelect: () => void;
}

const Card = ({
  variant,
  title,
  subtitle,
  image,
  symbol,
  date,
  seal,
  tone,
  focusY,
  onSelect,
}: IProps) => {
  const handles = useCssHandles(PortalCardHandles);

  const artStyle = {
    '--image': `url(${JSON.stringify(image)})`,
    ...(focusY !== undefined && { '--portal-focus-y': `${focusY}%` }),
  } as CSSProperties;

  return (
    <button
      type="button"
      className={`${handles.portalCard} ${handles.portalCard}--${variant}${tone ? ` ${handles.portalCard}--${tone}` : ''}`}
      onClick={onSelect}
    >
      <span
        className={handles.portalCardArt}
        aria-hidden="true"
        style={artStyle}
      />
      {symbol && (
        <span className={handles.portalCardSymbol} aria-hidden="true">
          {symbol}
        </span>
      )}
      {seal && (
        <span className={handles.portalCardSeal} aria-hidden="true">
          {seal}
        </span>
      )}
      {date && (
        <span className={handles.portalCardDate}>
          {date.day}
          <small className={handles.portalCardMonth}>{date.month}</small>
        </span>
      )}
      <span className={handles.portalCardCaption}>
        <strong className={handles.portalCardTitle}>{title}</strong>
        <small className={handles.portalCardSubtitle}>{subtitle}</small>
      </span>
    </button>
  );
};

export default Card;
