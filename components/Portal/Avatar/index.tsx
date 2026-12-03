'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { avatarTone, initials } from '@/lib/portalView';

import PortalAvatarHandles from './handles';

interface IProps {
  name: string;
}

const Avatar = ({ name }: IProps) => {
  const handles = useCssHandles(PortalAvatarHandles);

  return (
    <span
      className={`${handles.portalAvatar} ${handles.portalAvatar}--${avatarTone(name)}`}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
};

export default Avatar;
