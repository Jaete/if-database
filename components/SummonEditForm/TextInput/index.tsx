'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import TextInputHandles from './handles';

interface IProps {
  label: string;
  path: string;
  value: string | undefined;
  onChange: (next: string) => void;
  placeholder?: string;
  error?: string;
}

const TextInput = ({
  label,
  path,
  value,
  onChange,
  placeholder,
  error,
}: IProps) => {
  const handles = useCssHandles(TextInputHandles);
  return (
    <FieldFrame label={label} path={path} error={error}>
      {(aria) => (
        <input
          {...aria}
          type="text"
          className={handles.smfControl}
          value={value ?? ''}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </FieldFrame>
  );
};

export default TextInput;
