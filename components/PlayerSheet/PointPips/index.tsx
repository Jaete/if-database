import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import PointPipsHandles from './handles';
import '@/styles/components/pointPips.scss';

interface IProps {
  filled: number;
  total: number;
}

/** Heritage points as diamonds; the number is always written beside them. */
const PointPips = ({ filled, total }: IProps) => {
  const handles = useCssHandles(PointPipsHandles);
  return (
    <span className={handles.sheetPips} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i
          key={i}
          className={`${handles.sheetPip}${
            i < filled ? ` ${applyModifiers(handles.sheetPip, 'on')}` : ''
          }`}
        />
      ))}
    </span>
  );
};

export default PointPips;
