'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { LOCATION_MAX, unlocksShop } from '@/lib/sheetLocation';
import { PinIcon } from '../../../Icons';
import EditableText from '../../EditableText';
import { useEditing } from '../../EditingContext';
import { useLevelUp } from '../../LevelUpContext';
import LocationRowHandles from './handles';
import StatusPanelHandles from '../handles';

const SHOP_NAME = 'Torre Amarela';
const LABEL = 'Localização atual';

/** The first line of Identity: free text that only the staff writes. */
const LocationRow = () => {
  const handles = useCssHandles(LocationRowHandles);
  const panel = useCssHandles(StatusPanelHandles);
  const { editable, value, setField } = useEditing();
  const { access } = useLevelUp();
  const location = String(value('location') ?? '');
  const unlocked = unlocksShop(location);

  return (
    <div className={`${panel.sheetIdentityItem} ${handles.sheetLocation}`}>
      <dt className={panel.sheetIdentityTerm}>{LABEL}</dt>
      <dd
        className={`${panel.sheetIdentityValue} ${handles.sheetLocationValue}`}
      >
        <PinIcon />
        <span className={handles.sheetLocationText}>
          <EditableText
            path="location"
            label={LABEL}
            placeholder="Sem localização"
            // '' and not undefined: a cleared field has to reach the server.
            onWrite={(next) =>
              setField('location', String(next ?? '').slice(0, LOCATION_MAX))
            }
          >
            {location || (
              <em className={handles.sheetLocationNone}>Não informada</em>
            )}
          </EditableText>
        </span>
        {editable && !unlocked && (
          <button
            type="button"
            className={handles.sheetLocationFill}
            onClick={() => setField('location', SHOP_NAME)}
          >
            Pôr em {SHOP_NAME}
          </button>
        )}
      </dd>
      {editable ? (
        <dd className={handles.sheetLocationNote}>
          {unlocked
            ? 'Aqui o dono da ficha compra das lojas sem passar pelo narrador.'
            : `Só em “${SHOP_NAME}” o dono da ficha compra das lojas sem passar pelo narrador.`}
        </dd>
      ) : (
        access.isOwner &&
        unlocked && (
          <dd className={handles.sheetLocationNote}>
            Você pode comprar das lojas na aba Equipamento.
          </dd>
        )
      )}
    </div>
  );
};

export default LocationRow;
