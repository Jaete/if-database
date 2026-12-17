'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isImageUrl } from '@/lib/imageUrl';
import Portrait from '../Portrait';
import AdventurePortraitHandles from './handles';
import '@/styles/components/adventurePortrait.scss';

interface IProps {
  name: string;
  image?: string;
  size?: 'sm' | 'md' | 'lg';
  /**
   * The portrait is the only thing that names the sheet (no name written next
   * to it): it keeps its accessible label. Otherwise it is decoration, so a
   * screen reader does not repeat the name.
   */
  labeled?: boolean;
}

/** Up to two initials; a name without letters falls back to a bullet. */
const initialsOf = (name: string) => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('');
  return letters.toLocaleUpperCase('pt-BR') || '•';
};

/**
 * The sheet's portrait at a fixed small size. Without an image it shows the
 * sheet's initials; the level is written next to the name, never on the frame.
 */
const AdventurePortrait = ({
  name,
  image,
  size = 'md',
  labeled = false,
}: IProps) => {
  const handles = useCssHandles(AdventurePortraitHandles);
  const hasImage = !!image && isImageUrl(image);
  return (
    <span
      className={`${handles.adventurePortrait} ${applyModifiers(handles.adventurePortrait, size)}`}
      aria-hidden={labeled ? undefined : true}
    >
      {hasImage ? (
        <Portrait image={image} name={name} />
      ) : (
        <span
          className={handles.adventurePortraitInitials}
          role={labeled ? 'img' : undefined}
          aria-label={labeled ? `Retrato de ${name} (sem imagem)` : undefined}
        >
          {initialsOf(name)}
        </span>
      )}
    </span>
  );
};

export default AdventurePortrait;
