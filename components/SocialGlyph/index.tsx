import type { ComponentType, SVGProps } from 'react';

import { DiscordIcon } from '../Icons';

/** Icon values the CMS draws as SVG; any other value is shown as text. */
export const BRAND_ICONS: Record<
  string,
  { name: string; Icon: ComponentType<SVGProps<SVGSVGElement>> }
> = {
  discord: { name: 'Discord', Icon: DiscordIcon },
};

interface IProps {
  icon: string;
}

const SocialGlyph = ({ icon }: IProps) => {
  if (!Object.hasOwn(BRAND_ICONS, icon)) return icon;
  const { Icon } = BRAND_ICONS[icon];
  return <Icon />;
};

export default SocialGlyph;
