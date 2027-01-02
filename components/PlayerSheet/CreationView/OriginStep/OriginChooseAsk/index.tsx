'use client';

import { useEffect, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { CHOOSABLE_ORIGINS, type IOriginCity } from '@/lib/originCities';
import { D10Icon } from '../../../../Icons';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import { useDialogFocus } from '../../../LevelUpView/useDialogFocus';
import CreationViewHandles from '../../handles';
import { useEscape } from '../useEscape';
import OriginChooseAskHandles from './handles';

interface IProps {
  busy: boolean;
  onCancel: () => void;
  onChoose: (slug: string) => void;
}

/** Pick one of the nine cities, then confirm: there is no taking it back. */
const OriginChooseAsk = ({ busy, onCancel, onChoose }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const view = useCssHandles(CreationViewHandles);
  const handles = useCssHandles(OriginChooseAskHandles);
  const [city, setCity] = useState<IOriginCity | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [ack, setAck] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef);
  useEscape(onCancel);

  // The focused button leaves with its pane.
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, [confirming]);

  return (
    <div className={lu.luVeil}>
      <div
        ref={panelRef}
        tabIndex={-1}
        className={lu.luSealDlg}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cr-origin-choose-title"
      >
        <div className={lu.luWax} data-roll>
          <D10Icon />
        </div>
        {confirming && city ? (
          <>
            <h3 id="cr-origin-choose-title">Nascer em {city.name}?</h3>
            <ul className={lu.luWarnList}>
              <li>
                <b>Não dá para voltar.</b> Não há troca de cidade nem rolagem
                depois.
              </li>
              <li>
                <b>Você abre mão do décimo resultado.</b> Só o dado pode dar
                Amazona (Ilha das Amazonas) ou Andarilho.
              </li>
            </ul>
            <label className={lu.luCheck}>
              <input
                type="checkbox"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              Entendi que a escolha é definitiva
            </label>
            <div className={lu.luDialogActs}>
              <LevelUpButton
                onClick={() => {
                  setAck(false);
                  setConfirming(false);
                }}
              >
                Voltar
              </LevelUpButton>
              <LevelUpButton
                variant="primary"
                size="lg"
                disabled={!ack || busy}
                onClick={() => onChoose(city.slug)}
              >
                Confirmar origem
              </LevelUpButton>
            </div>
          </>
        ) : (
          <>
            <h3 id="cr-origin-choose-title">Escolher a origem</h3>
            <p>Uma das nove cidades, sem rolar o dado.</p>
            <div
              className={handles.crOriginChoices}
              role="radiogroup"
              aria-labelledby="cr-origin-choose-title"
            >
              {CHOOSABLE_ORIGINS.map((option) => (
                <button
                  key={option.slug}
                  type="button"
                  role="radio"
                  className={view.crPickBtn}
                  aria-checked={city?.slug === option.slug}
                  onClick={() => setCity(option)}
                >
                  {option.name}
                </button>
              ))}
            </div>
            <div className={lu.luDialogActs}>
              <LevelUpButton onClick={onCancel}>Cancelar</LevelUpButton>
              <LevelUpButton
                variant="primary"
                size="lg"
                disabled={!city}
                onClick={() => setConfirming(true)}
              >
                Continuar
              </LevelUpButton>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

export default OriginChooseAsk;
