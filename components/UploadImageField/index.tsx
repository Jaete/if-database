'use client';

import FieldFrame from '../FieldFrame';
import { fieldErrorId, fieldHintId, fieldLabelId } from '../FieldFrame/aria';
import ImageField from '../ImageField';

interface IProps {
  id: string;
  label: string;
  value: string;
  onChange: (next: string) => void;
  aspect: 'portrait' | 'landscape' | 'square' | 'wide';
  /** Proporção e tamanho recomendados, sob o campo. */
  hint?: string;
  error?: string | null;
}

/** Imagem do portal: só envio de arquivo (nada de URL externa). */
const UploadImageField = ({
  id,
  label,
  value,
  onChange,
  aspect,
  hint,
  error,
}: IProps) => (
  <FieldFrame id={id} label={label} hint={hint} error={error} labelFor={false}>
    <ImageField
      id={id}
      value={value}
      onChange={onChange}
      aspect={aspect}
      allowExternal={false}
      uploadUrl="/api/portal/images"
      describedBy={[
        fieldLabelId(id),
        hint && fieldHintId(id),
        error && fieldErrorId(id),
      ]
        .filter(Boolean)
        .join(' ')}
    />
  </FieldFrame>
);

export default UploadImageField;
