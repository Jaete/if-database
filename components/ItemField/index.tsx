'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { AlertIcon } from '../Icons';
import ItemFieldHandles from './handles';
import '@/styles/components/itemField.scss';

interface IProps {
  label: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string | null;
  // O campo foi editado no app (num registro do fórum): marca e devolve.
  curated?: boolean;
  onRelease?: () => void;
  className?: string;
  children: ReactNode;
}

/** Rótulo, ajuda, erro e a marca "editado no app" de um campo de formulário. */
const ItemField = ({
  label,
  htmlFor,
  required,
  hint,
  error,
  curated,
  onRelease,
  className,
  children,
}: IProps) => {
  const handles = useCssHandles(ItemFieldHandles);
  const Label = htmlFor ? 'label' : 'span';
  return (
    <div
      className={`${handles.itemField}${
        error ? ` ${applyModifiers(handles.itemField, 'invalid')}` : ''
      }${className ? ` ${className}` : ''}`}
    >
      {label && (
        <Label
          className={handles.itemFieldLabel}
          {...(htmlFor ? { htmlFor } : {})}
        >
          {label}
          {required && (
            <span className={handles.itemFieldReq} aria-hidden="true">
              *
            </span>
          )}
        </Label>
      )}
      {children}
      {curated && (
        <span className={handles.itemFieldCurated}>
          <b>editado no app</b>A importação do fórum não sobrescreve este campo.
          {onRelease && (
            <button
              type="button"
              className={handles.itemFieldRelease}
              onClick={onRelease}
            >
              Devolver ao fórum
            </button>
          )}
        </span>
      )}
      {hint && <span className={handles.itemFieldHelp}>{hint}</span>}
      {error && (
        <span className={handles.itemFieldError} role="alert">
          <AlertIcon />
          {error}
        </span>
      )}
    </div>
  );
};

export default ItemField;
