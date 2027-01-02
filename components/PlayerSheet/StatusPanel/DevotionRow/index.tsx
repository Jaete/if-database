'use client';

import type { IPublicPlayer } from '@/db/players/publicFields';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useDevotionDeities } from '@/hooks/useDevotionDeities';
import { findDevotionDeity } from '@/lib/pantheon/devotion';
import { divineGrantsOf, pickedProficiency } from '@/lib/pantheon/divineGrants';
import DivineTrait from '../../../DivineTrait';
import EditableText from '../../EditableText';
import EditableTextHandles from '../../EditableText/handles';
import { useEditing } from '../../EditingContext';
import DevotionRowHandles from './handles';
import { useDivinePick } from './useDivinePick';
import StatusPanelHandles from '../handles';

const LABEL = 'Adoração';

interface IProps {
  player: IPublicPlayer;
}

/** The "Adoração" line of Identidade: a pick from the Panteão. */
const DevotionRow = ({ player }: IProps) => {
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
  const picked = deity && pickedProficiency(deity.slug, player.divinePick);
  const pick = useDivinePick(player);
  // Only for the saved deity: a drafted one has nothing to pick yet.
  const canPick =
    !editable &&
    !!deity &&
    player.divine?.slug === deity.slug &&
    (pick.isStaff || (pick.isOwner && !picked));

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
          <DivineTrait
            trait={deity.divineTrait}
            sheet={{
              grants: divineGrantsOf(deity.slug),
              picked,
              onPick: canPick ? pick.choose : undefined,
              busy: pick.busy,
              error: pick.error,
            }}
          />
        </dd>
      )}
    </div>
  );
};

export default DevotionRow;
