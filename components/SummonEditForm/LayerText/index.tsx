'use client';

import { useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import AreaInput from '../AreaInput';
import OriginSlot from '../OriginSlot';
import TextInput from '../TextInput';
import LayerTextHandles from './handles';

interface IProps {
  label: string;
  path: string;
  /** The text of the common sheet. */
  base: string | undefined;
  /** What this use says instead. */
  value: string | undefined;
  useName: string;
  onChange: (next: string) => void;
  area?: boolean;
  tall?: boolean;
}

/** A text of one use over the common one: writing covers, erasing returns. */
const LayerText = ({
  label,
  path,
  base,
  value,
  useName,
  onChange,
  area,
  tall,
}: IProps) => {
  const handles = useCssHandles(LayerTextHandles);
  // Kept while typing, so that erasing does not jump to the common text.
  const [held, setHeld] = useState<string | null>(null);
  const Control = area ? AreaInput : TextInput;
  const current = value
    ? { value, src: 'use' as const }
    : { value: base, ...(base ? { src: 'own' as const } : {}) };

  return (
    <div className={handles.smfLayerText}>
      <OriginSlot
        label={label}
        current={current}
        below={base ? { value: base, src: 'own' } : { value: undefined }}
        mine="use"
        useName={useName}
        onBack={() => {
          setHeld(null);
          onChange('');
        }}
        onBlur={() => setHeld(null)}
      >
        <Control
          label={label}
          path={path}
          value={held ?? value ?? base}
          {...(area ? { tall } : {})}
          onChange={(next: string) => {
            setHeld(next);
            onChange(next);
          }}
        />
      </OriginSlot>
    </div>
  );
};

export default LayerText;
