'use client';

import { useId, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useFieldError } from '../formContext';
import FieldFrameHandles from './handles';

interface IProps {
  label: string;
  path: string;
  /** Wins over the error the last save left on the path. */
  error?: string;
  children: (props: {
    id: string;
    'aria-invalid'?: true;
    'aria-describedby'?: string;
  }) => ReactNode;
}

const FieldFrame = ({ label, path, error, children }: IProps) => {
  const handles = useCssHandles(FieldFrameHandles);
  const id = useId();
  const saved = useFieldError(path);
  const shown = error ?? saved;
  return (
    <div className={handles.smfField} data-path={path}>
      <label className={handles.smfLabel} htmlFor={id}>
        {label}
      </label>
      {children({
        id,
        ...(shown
          ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` }
          : {}),
      })}
      {shown && (
        <p id={`${id}-error`} className={handles.smfError}>
          {shown}
        </p>
      )}
    </div>
  );
};

export default FieldFrame;
