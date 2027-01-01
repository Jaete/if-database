'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { useDevotionDeities } from '@/hooks/useDevotionDeities';
import { findDevotionDeity } from '@/lib/pantheon/devotion';
import DivineTrait from '../../../DivineTrait';
import EditableText from '../../EditableText';
import EditableTextHandles from '../../EditableText/handles';
import { useEditing } from '../../EditingContext';
import DevotionRowHandles from './handles';
import StatusPanelHandles from '../handles';

const LABEL = 'Adoração';

/** The "Adoração" line of Identidade: a pick from the Panteão. */
const DevotionRow = () => {
  const handles = useCssHandles(DevotionRowHandles);
  const panel = useCssHandles(StatusPanelHandles);
  const field = useCssHandles(EditableTextHandles);
  const { editable, value, setField, isFieldDirty } = useEditing();
  const current = String(value('deity') ?? '');
  const { deities, loaded, failed } = useDevotionDeities(editable || !!current);
  const deity = findDevotionDeity(current, deities);
  // Judged only after the Panteão has loaded; text that is not exactly a
  // registered name stays as written until replaced.
  const freeText =
    loaded && !!current && !deities.some((d) => d.name === current);
  const showCurrent = !!current && (!loaded || freeText);

  return (
    <div className={`${panel.sheetIdentityItem} ${handles.sheetDevotion}`}>
      <dt className={panel.sheetIdentityTerm}>{LABEL}</dt>
      <dd className={panel.sheetIdentityValue}>
        {editable ? (
          <>
            <select
              className={`${field.sheetEditableInput} ${field.sheetEditableSelect}${
                isFieldDirty('deity')
                  ? ` ${field.sheetEditableSelect}--dirty`
                  : ''
              }`}
              value={current}
              aria-label={LABEL}
              onKeyDown={(event) => event.stopPropagation()}
              // '' and not undefined: a cleared field has to reach the server.
              onChange={(event) => setField('deity', event.target.value)}
            >
              <option value="">Nenhuma</option>
              {showCurrent && (
                <option value={current}>
                  {freeText ? `${current} (texto atual)` : current}
                </option>
              )}
              {deities.map((option) => (
                <option key={option.slug} value={option.name}>
                  {option.name}
                </option>
              ))}
            </select>
            {freeText && (
              <span className={handles.sheetDevotionNote}>
                Texto livre:{' '}
                <EditableText
                  path="deity"
                  label={`${LABEL} (texto livre)`}
                  onWrite={(next) => setField('deity', String(next ?? ''))}
                />
              </span>
            )}
            {failed && (
              <span className={handles.sheetDevotionNote}>
                Não foi possível carregar o Panteão.
              </span>
            )}
          </>
        ) : deity ? (
          <>
            <a
              className={handles.sheetDevotionLink}
              href={`/pantheon/${deity.slug}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {deity.name}
            </a>
            {current !== deity.name && (
              <span className={handles.sheetDevotionNote}>
                Na ficha: {current}
              </span>
            )}
          </>
        ) : (
          current
        )}
      </dd>
      {deity?.divineTrait && (
        <dd>
          <DivineTrait trait={deity.divineTrait} />
        </dd>
      )}
    </div>
  );
};

export default DevotionRow;
