'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import FieldFrame from '../FieldFrame';
import { fieldAria } from '../FieldFrame/aria';
import FocusRangeHandles from './handles';
import '@/styles/components/focusRange.scss';

interface IProps {
  id: string;
  label: string;
  /** Posição vertical em %, de 0 (topo) a 100. */
  value: number;
  onChange: (next: number) => void;
  /** Imagem mostrada na miniatura de enquadramento. */
  image?: string;
  error?: string | null;
}

/** Enquadramento vertical de uma arte, com a miniatura recortada ao lado. */
const FocusRange = ({ id, label, value, onChange, image, error }: IProps) => {
  const handles = useCssHandles(FocusRangeHandles);

  return (
    <FieldFrame
      id={id}
      label={label}
      hint="Qual parte da imagem aparece no card: 0% é o topo."
      error={error}
    >
      <div className={handles.focusRangeRow}>
        <span
          className={handles.focusRangeCrop}
          style={{
            backgroundImage: image
              ? `url(${JSON.stringify(image)})`
              : undefined,
            backgroundPosition: `50% ${value}%`,
          }}
          aria-hidden="true"
        />
        <input
          id={id}
          className={handles.focusRangeInput}
          type="range"
          min={0}
          max={100}
          step={1}
          value={value}
          aria-valuetext={`${value}%`}
          onChange={(event) => onChange(Number(event.target.value))}
          {...fieldAria(id, { hasHint: true, error })}
        />
        <output className={handles.focusRangeOutput} htmlFor={id}>
          {value}%
        </output>
      </div>
    </FieldFrame>
  );
};

export default FocusRange;
