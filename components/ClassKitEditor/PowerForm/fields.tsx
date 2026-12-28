'use client';

import { useId, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { CloseIcon, PlusIcon } from '../../Icons';
import PowerFormHandles from './handles';

interface ITextProps {
  label: string;
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  /** The server's limit for the field. */
  max?: number;
  /** Long text, with its own line breaks. */
  long?: boolean;
  numeric?: boolean;
}

/** Plain text that grows with what is typed. */
export const TextField = ({
  label,
  value,
  onChange,
  placeholder,
  max = 500,
  long,
  numeric,
}: ITextProps) => {
  const handles = useCssHandles(PowerFormHandles);
  const id = useId();
  const props = {
    id,
    value,
    placeholder,
    maxLength: max,
    className: handles.kpfInput,
  };
  return (
    <div className={handles.kpfField}>
      <label htmlFor={id}>{label}</label>
      {numeric ? (
        <input
          {...props}
          type="text"
          inputMode="numeric"
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <textarea
          {...props}
          rows={long ? 8 : 1}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  );
};

/** How many times: − number +, from 1. */
export const Times = ({
  value,
  onChange,
}: {
  value: number;
  onChange: (next: number) => void;
}) => {
  const handles = useCssHandles(PowerFormHandles);
  return (
    <div className={`${handles.kpfField} ${handles.kpfTimes}`}>
      <span>Vezes</span>
      <span className={handles.kpfStepper} role="group" aria-label="Vezes">
        <button
          type="button"
          aria-label="Menos uma vez"
          disabled={value <= 1}
          onClick={() => onChange(value - 1)}
        >
          −
        </button>
        <output>{value}</output>
        <button
          type="button"
          aria-label="Mais uma vez"
          onClick={() => onChange(value + 1)}
        >
          +
        </button>
      </span>
    </div>
  );
};

export const RemoveButton = ({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) => {
  const handles = useCssHandles(PowerFormHandles);
  return (
    <button
      type="button"
      className={handles.kpfRemove}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <CloseIcon />
    </button>
  );
};

export const AddButton = ({
  children,
  disabled,
  onClick,
}: {
  children: ReactNode;
  disabled?: boolean;
  onClick: () => void;
}) => {
  const handles = useCssHandles(PowerFormHandles);
  return (
    <div>
      <button
        type="button"
        className={handles.kpfAdd}
        disabled={disabled}
        onClick={onClick}
      >
        <PlusIcon />
        {children}
      </button>
    </div>
  );
};

/** A list without the item at `index`, or with it replaced. */
export const without = <T,>(list: T[], index: number) =>
  list.filter((_, i) => i !== index);

export const replaced = <T,>(list: T[], index: number, item: T) =>
  list.map((other, i) => (i === index ? item : other));

/** `object` with `key` set, or left out when `value` is `undefined`. */
export const withKey = <T extends object, K extends keyof T>(
  object: T,
  key: K,
  value: T[K] | undefined
): T => {
  const next = { ...object };
  if (value === undefined) delete next[key];
  else next[key] = value;
  return next;
};

/** Server limit of entries in each list. */
export const MAX_ENTRIES = 24;
