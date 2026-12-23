'use client';

import { useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { ORIGIN_DIE, type Sex } from '@/lib/originCities';
import { D10Icon } from '../../../../Icons';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import { useDialogFocus } from '../../../LevelUpView/useDialogFocus';
import { useEscape } from '../useEscape';

interface IProps {
  sex: Sex;
  busy: boolean;
  onCancel: () => void;
  onRoll: () => void;
}

/** The warning before the origin die, like the other rolls. */
const OriginRollAsk = ({ sex, busy, onCancel, onRoll }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const [ack, setAck] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useDialogFocus(panelRef);
  useEscape(onCancel);

  return (
    <div className={lu.luVeil}>
      <div
        ref={panelRef}
        tabIndex={-1}
        className={lu.luSealDlg}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="cr-origin-title"
      >
        <div className={lu.luWax} data-roll>
          <D10Icon />
        </div>
        <h3 id="cr-origin-title">Rolar a origem?</h3>
        <p>Um 1d{ORIGIN_DIE} decide onde a personagem nasceu.</p>
        <ul className={lu.luWarnList}>
          <li>
            <b>Não dá para voltar.</b> Não há segunda rolagem nem troca de
            cidade depois.
          </li>
          <li>
            <b>O sexo trava junto.</b> Está marcado{' '}
            {sex === 'F' ? 'Feminino' : 'Masculino'}. Confira antes de rolar.
          </li>
          <li>
            <b>A rolagem fica gravada:</b> valor, data, hora e quem rolou. A
            staff vê isso na revisão.
          </li>
        </ul>
        <label className={lu.luCheck}>
          <input
            type="checkbox"
            checked={ack}
            onChange={(e) => setAck(e.target.checked)}
          />
          Entendi que o resultado é definitivo
        </label>
        <div className={lu.luDialogActs}>
          <LevelUpButton onClick={onCancel}>Cancelar</LevelUpButton>
          <LevelUpButton
            variant="primary"
            size="lg"
            disabled={!ack || busy}
            onClick={onRoll}
          >
            Rolar 1d{ORIGIN_DIE}
          </LevelUpButton>
        </div>
      </div>
    </div>
  );
};

export default OriginRollAsk;
