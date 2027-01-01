'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useDevotionDeities } from '@/hooks/useDevotionDeities';
import DeitySelectHandles from './handles';

interface IProps {
  value: string;
  onChange: (next: string) => void;
}

/** "Adoração": a pick from the Panteão; older free text stays until replaced. */
const DeitySelect = ({ value, onChange }: IProps) => {
  const handles = useCssHandles(DeitySelectHandles);
  const { deities, loaded, failed } = useDevotionDeities(true);
  // Only judged once the Panteão has loaded; before that the stored value stays as is.
  const freeText = loaded && !!value && !deities.some((d) => d.name === value);
  const showCurrent = !!value && (!loaded || freeText);

  return (
    <div className={handles.fieldGroup}>
      <label className={handles.label} htmlFor="deity">
        Adoração
      </label>
      <select
        id="deity"
        className={handles.select}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">Nenhuma</option>
        {showCurrent && (
          <option value={value}>
            {freeText ? `${value} (texto atual)` : value}
          </option>
        )}
        {deities.map((deity) => (
          <option key={deity.slug} value={deity.name}>
            {deity.name}
          </option>
        ))}
      </select>
      {freeText && (
        <>
          <input
            className={handles.input}
            aria-label="Adoração (texto livre)"
            value={value}
            onChange={(event) => onChange(event.target.value)}
          />
          <p className={handles.deitySelectHint}>
            Texto livre, sem vínculo com o Panteão.
          </p>
        </>
      )}
      {failed && (
        <p className={handles.deitySelectHint}>
          Não foi possível carregar o Panteão.
        </p>
      )}
    </div>
  );
};

export default DeitySelect;
