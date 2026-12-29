'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import AreaInputHandles from './handles';

interface IProps {
  label: string;
  path: string;
  value: string | undefined;
  onChange: (next: string) => void;
  placeholder?: string;
  tall?: boolean;
}

const AreaInput = ({
  label,
  path,
  value,
  onChange,
  placeholder,
  tall,
}: IProps) => {
  const handles = useCssHandles(AreaInputHandles);
  return (
    <FieldFrame label={label} path={path}>
      {(aria) => (
        <textarea
          {...aria}
          className={`${handles.smfControl} ${tall ? handles.smfAreaTall : handles.smfArea}`}
          value={value ?? ''}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </FieldFrame>
  );
};

export default AreaInput;
