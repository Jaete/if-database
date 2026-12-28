import { useCssHandles } from '@/hooks/useCssHandles';

import { ThemeDarkIcon, ThemeLightIcon } from '../../../Icons';
import PortalThemeGlyphHandles from './handles';

interface IProps {
  className: string;
  animated: boolean;
}

/**
 * Sun and moon in one spot; the parent's `aria-checked` (dark theme on) picks
 * which one shows. Styles: portal/_quickActions.scss.
 */
const ThemeGlyph = ({ className, animated }: IProps) => {
  const handles = useCssHandles(PortalThemeGlyphHandles);

  return (
    <span
      className={`${handles.portalThemeGlyph} ${className}${
        animated ? ` ${handles.portalThemeGlyph}--animated` : ''
      }`}
      aria-hidden="true"
    >
      <ThemeLightIcon className={handles.portalThemeGlyphSun} />
      <ThemeDarkIcon className={handles.portalThemeGlyphMoon} />
    </span>
  );
};

export default ThemeGlyph;
