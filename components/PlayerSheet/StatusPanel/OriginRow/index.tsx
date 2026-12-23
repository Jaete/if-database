'use client';

import type { IPublicPlayer } from '@/db/players/publicFields';
import { useCssHandles } from '@/hooks/useCssHandles';
import { ORIGIN_TABLE } from '@/lib/originCities';
import EditableTextHandles from '../../EditableText/handles';
import { useEditing } from '../../EditingContext';
import StatusPanelHandles from '../handles';
import OriginRowHandles from './handles';
import { useRefusedEvolution } from './useRefusedEvolution';

interface IProps {
  player: IPublicPlayer;
}

// The last face differs by sex; the staff may set either.
const CITIES = ORIGIN_TABLE.flatMap((row) =>
  row.F.slug === row.M.slug ? [row.F] : [row.F, row.M]
);

/** The "Origem" line of Identidade: not the kingdom, and only the staff edits. */
const OriginRow = ({ player }: IProps) => {
  const handles = useCssHandles(OriginRowHandles);
  const status = useCssHandles(StatusPanelHandles);
  const field = useCssHandles(EditableTextHandles);
  const { editable, read, setField, revertField, isFieldDirty } = useEditing();
  const refused = useRefusedEvolution(player);

  const saved = player.originCity?.slug ?? '';
  const dirty = isFieldDirty('originCity');
  const current = dirty ? (read<string | null>('originCity') ?? '') : saved;

  return (
    <div className={status.sheetIdentityItem}>
      <dt className={status.sheetIdentityTerm}>Origem</dt>
      <dd className={status.sheetIdentityValue}>
        {editable ? (
          <select
            className={`${field.sheetEditableInput} ${field.sheetEditableSelect}${
              dirty ? ` ${field.sheetEditableSelect}--dirty` : ''
            }`}
            value={current}
            aria-label="Origem"
            onKeyDown={(event) => event.stopPropagation()}
            onChange={(event) => {
              const next = event.target.value;
              if (next === saved) revertField('originCity');
              else setField('originCity', next || null);
            }}
          >
            <option value="">Vazio</option>
            {CITIES.map((city) => (
              <option key={city.slug} value={city.slug}>
                {city.name}
              </option>
            ))}
          </select>
        ) : (
          player.originCity?.name
        )}
        {refused && (
          <small className={handles.sheetOriginNote}>{refused}</small>
        )}
      </dd>
    </div>
  );
};

export default OriginRow;
