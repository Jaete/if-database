'use client';

import Image from 'next/image';
import { useCssHandles } from '@/hooks/useCssHandles';
import { MedalFrameIcon } from '../Icons';
import MedalBadgeHandles from './handles';
import '@/styles/components/medalBadge.scss';

interface IProps {
  /** Empty draws the dashed placeholder. */
  icon?: string;
}

/** A medal as the forum frames it. Fills the width of its parent. */
const MedalBadge = ({ icon }: IProps) => {
  const handles = useCssHandles(MedalBadgeHandles);
  return (
    <span className={handles.medalBadge} aria-hidden="true">
      <MedalFrameIcon className={handles.medalBadgeFrame} />
      {icon ? (
        <span className={handles.medalBadgeArt}>
          <Image src={icon} alt="" fill sizes="88px" unoptimized />
        </span>
      ) : (
        <span className={handles.medalBadgeEmpty} />
      )}
    </span>
  );
};

export default MedalBadge;
