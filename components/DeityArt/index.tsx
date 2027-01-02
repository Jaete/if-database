'use client';

import Image from 'next/image';
import { useImageStatus } from '@/hooks/useImageStatus';
import { imageSourceProps } from '@/lib/imageUrl';
import Skeleton from '../Skeleton';

interface IProps {
  src: string;
  alt: string;
  /** Goes on the <img>; the parent box sets the size and must be relative. */
  className?: string;
  sizes: string;
  /** The art above the fold: loaded eagerly with high priority. */
  priority?: boolean;
}

/**
 * Deity art with a skeleton until it loads. The skeleton is unmounted once the
 * image settles (also on error, so it never shimmers forever), and it sits
 * under the image, so the swap moves nothing.
 */
const DeityArt = ({ src, alt, className, sizes, priority = false }: IProps) => {
  const { status, ref, onLoad, onError } = useImageStatus(src);
  return (
    <>
      {status === 'loading' && <Skeleton />}
      <Image
        ref={ref}
        className={className}
        src={src}
        alt={alt}
        fill
        sizes={sizes}
        {...imageSourceProps(src)}
        loading={priority ? 'eager' : undefined}
        fetchPriority={priority ? 'high' : undefined}
        onLoad={onLoad}
        onError={onError}
      />
    </>
  );
};

export default DeityArt;
