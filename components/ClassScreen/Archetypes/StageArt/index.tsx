'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import { useCssHandles } from '@/hooks/useCssHandles';
import Skeleton from '../../../Skeleton';
import { isArtReady, markArtReady, preloadArt } from '../preloadArt';
import StageArtHandles from './handles';

interface IProps {
  src: string;
  alt: string;
  /** Art of the next archetype, downloaded once this one is done. */
  next?: string;
}

/** Give it `key={src}`: another art starts over from the skeleton. */
const StageArt = ({ src, alt, next }: IProps) => {
  const handles = useCssHandles(StageArtHandles);
  const [settled, setSettled] = useState(() => isArtReady(src));

  useEffect(() => {
    if (settled) preloadArt(next);
  }, [settled, next]);

  return (
    <div className={handles.csStageArt}>
      <Image
        className={handles.csStageImage}
        src={src}
        alt={alt}
        width={1280}
        height={720}
        loading="eager"
        unoptimized
        onLoad={() => {
          markArtReady(src);
          setSettled(true);
        }}
        onError={() => setSettled(true)}
      />
      {!settled && <Skeleton />}
    </div>
  );
};

export default StageArt;
