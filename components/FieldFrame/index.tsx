'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon } from '../Icons';
import { fieldErrorId, fieldHintId, fieldLabelId } from './aria';
import FieldFrameHandles from './handles';
import '@/styles/components/fieldFrame.scss';

interface IProps {
  /** Id do controle; os textos de apoio derivam dele (ver `aria.ts`). */
  id: string;
  label: string;
  /** Marca o campo como opcional ao lado do rótulo. */
  optional?: boolean;
  hint?: string;
  error?: string | null;
  /** Contador "n/máx" (vira aviso a 90% e erro acima do máximo). */
  count?: { length: number; max: number };
  /** `false` quando o controle é um grupo: o rótulo vira um `span` com id. */
  labelFor?: boolean;
  children: ReactNode;
}

/** Rótulo, dica, contador e erro em volta de um controle de formulário. */
const FieldFrame = ({
  id,
  label,
  optional,
  hint,
  error,
  count,
  labelFor = true,
  children,
}: IProps) => {
  const handles = useCssHandles(FieldFrameHandles);
  const level =
    count && count.length > count.max
      ? 'over'
      : count && count.length >= count.max * 0.9
        ? 'near'
        : null;
  const labelContent = (
    <>
      {label}
      {optional && <span className={handles.fieldFrameOptional}>opcional</span>}
    </>
  );

  return (
    <div className={handles.fieldFrame}>
      {labelFor ? (
        <label className={handles.fieldFrameLabel} htmlFor={id}>
          {labelContent}
        </label>
      ) : (
        <span className={handles.fieldFrameLabel} id={fieldLabelId(id)}>
          {labelContent}
        </span>
      )}
      {children}
      {(hint || count) && (
        <div className={handles.fieldFrameMeta}>
          {hint && (
            <span className={handles.fieldFrameHint} id={fieldHintId(id)}>
              {hint}
            </span>
          )}
          {count && (
            <span
              className={`${handles.fieldFrameCount}${
                level
                  ? ` ${applyModifiers(handles.fieldFrameCount, level)}`
                  : ''
              }`}
            >
              {count.length}/{count.max}
            </span>
          )}
        </div>
      )}
      {error && (
        <p
          className={handles.fieldFrameError}
          id={fieldErrorId(id)}
          aria-live="polite"
        >
          <AlertIcon />
          {error}
        </p>
      )}
    </div>
  );
};

export default FieldFrame;
