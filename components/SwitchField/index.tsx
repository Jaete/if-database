'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { fieldAria, fieldHintId, fieldLabelId } from '../FieldFrame/aria';
import SwitchFieldHandles from './handles';
import '@/styles/components/switchField.scss';

interface IProps {
  id: string;
  label: string;
  /** Texto de apoio sob o rótulo. */
  hint?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Id do grupo de campos que este interruptor mostra ou esconde. */
  controls?: string;
  error?: string | null;
}

/** Interruptor (role="switch") com rótulo e apoio à esquerda. */
const SwitchField = ({
  id,
  label,
  hint,
  checked,
  onChange,
  controls,
  error,
}: IProps) => {
  const handles = useCssHandles(SwitchFieldHandles);

  return (
    <div className={handles.switchField}>
      <span className={handles.switchFieldText}>
        <span className={handles.switchFieldLabel} id={fieldLabelId(id)}>
          {label}
        </span>
        {hint && (
          <span className={handles.switchFieldHint} id={fieldHintId(id)}>
            {hint}
          </span>
        )}
      </span>
      <button
        type="button"
        role="switch"
        id={id}
        className={handles.switchFieldControl}
        aria-checked={checked}
        aria-labelledby={fieldLabelId(id)}
        aria-controls={controls}
        {...fieldAria(id, { hasHint: !!hint, error })}
        onClick={() => onChange(!checked)}
      />
      {error && <p className={handles.switchFieldError}>{error}</p>}
    </div>
  );
};

export default SwitchField;
