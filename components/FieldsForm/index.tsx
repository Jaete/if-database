'use client';

import { useId, useState, type FormEvent } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import InlineNotice from '../InlineNotice';
import { buttonClass } from '../VaultButton';
import FieldsFormHandles from './handles';
import '@/styles/components/fieldsForm.scss';

export interface IFormField {
  name: string;
  label: string;
  /** `code` is the six digit one sent by e-mail. */
  type: 'email' | 'code' | 'password';
}

interface IProps {
  fields: IFormField[];
  submitLabel: string;
  busy: boolean;
  /** Shown above the fields. */
  notice?: string;
  cancelLabel?: string;
  onSubmit: (values: Record<string, string>) => void;
  onCancel?: () => void;
}

const INPUT_PROPS = {
  email: { type: 'email', maxLength: 254, autoComplete: 'email' },
  code: {
    type: 'text',
    inputMode: 'numeric',
    maxLength: 6,
    pattern: '[0-9]{6}',
    autoComplete: 'one-time-code',
  },
  password: { type: 'password', maxLength: 128, autoComplete: 'off' },
} as const;

/** The e-mail and code steps of the accounts screens and switcher. */
const FieldsForm = ({
  fields,
  submitLabel,
  busy,
  notice,
  cancelLabel = 'Cancelar',
  onSubmit,
  onCancel,
}: IProps) => {
  const handles = useCssHandles(FieldsFormHandles);
  const id = useId();
  const [values, setValues] = useState<Record<string, string>>({});

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit(values);
    // Secrets do not linger in the form; a typed address does.
    setValues((current) =>
      Object.fromEntries(
        fields
          .filter((field) => field.type === 'email')
          .map((field) => [field.name, current[field.name] ?? ''])
      )
    );
  };

  return (
    <form className={handles.ffForm} onSubmit={submit}>
      {notice && (
        <div className={handles.ffNotice}>
          <InlineNotice tone="info">{notice}</InlineNotice>
        </div>
      )}
      {fields.map((field) => (
        <label
          key={field.name}
          className={handles.ffField}
          htmlFor={`${id}-${field.name}`}
        >
          {field.label}
          <input
            id={`${id}-${field.name}`}
            className={handles.ffInput}
            {...INPUT_PROPS[field.type]}
            value={values[field.name] ?? ''}
            onChange={(event) =>
              setValues({ ...values, [field.name]: event.target.value })
            }
            required
          />
        </label>
      ))}
      <div className={handles.ffActions}>
        <button
          type="submit"
          className={buttonClass('primary')}
          disabled={busy}
        >
          {busy ? 'Aguarde…' : submitLabel}
        </button>
        {onCancel && (
          <button
            type="button"
            className={buttonClass('ghost')}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
        )}
      </div>
    </form>
  );
};

export default FieldsForm;
