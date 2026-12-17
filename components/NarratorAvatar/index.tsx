'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import NarratorAvatarHandles from './handles';
import '@/styles/components/narratorAvatar.scss';

interface IProps {
  name: string;
  size?: 'sm' | 'md';
}

/** Initial of the narrator's name in a round badge (decorative). */
const NarratorAvatar = ({ name, size = 'md' }: IProps) => {
  const handles = useCssHandles(NarratorAvatarHandles);
  return (
    <span
      className={`${handles.narratorAvatar} ${applyModifiers(handles.narratorAvatar, size)}`}
      aria-hidden="true"
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
};

export default NarratorAvatar;
