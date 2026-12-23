'use client';

import { useEffect, useRef, useState } from 'react';
import type { IOriginView } from '@/lib/crossEvolution';
import { useCssHandles } from '@/hooks/useCssHandles';
import { ORIGIN_DIE } from '@/lib/originCities';
import { D10Icon } from '../../../../Icons';
import LevelUpButton from '@/components/LevelUpButton';
import OriginAudit from '../OriginAudit';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import { useDialogFocus } from '../../../LevelUpView/useDialogFocus';
import { originName } from '../originName';
import OriginRollStageHandles from './handles';

interface IProps {
  /** Absent while the die tumbles. */
  roll?: NonNullable<IOriginView['roll']>;
  offered: boolean;
  onContinue: () => void;
}

/** The die: the server has already recorded the result it reveals. */
const OriginRollStage = ({ roll, offered, onContinue }: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(OriginRollStageHandles);
  const [face, setFace] = useState(1);
  const rootRef = useRef<HTMLDivElement>(null);
  const continueRef = useRef<HTMLButtonElement>(null);
  useDialogFocus(rootRef);
  const rolling = !roll;

  useEffect(() => {
    if (!rolling) {
      continueRef.current?.focus();
      return;
    }
    const timer = window.setInterval(
      () => setFace(1 + Math.floor(Math.random() * ORIGIN_DIE)),
      70
    );
    return () => window.clearInterval(timer);
  }, [rolling]);

  if (!roll) {
    return (
      <div
        ref={rootRef}
        tabIndex={-1}
        className={`${lu.luRollStage} ${lu.luRollStage}--tumble`}
        role="dialog"
        aria-modal="true"
        aria-label="Rolando a origem"
      >
        <div className={lu.luRollDie} aria-hidden="true">
          <div>
            <D10Icon />
            <b>{face}</b>
          </div>
        </div>
        <div className={lu.luRollShadow} aria-hidden="true" />
        <p className={lu.luRollCap} role="status" aria-live="polite">
          Rolando 1d{ORIGIN_DIE}…
        </p>
      </div>
    );
  }

  return (
    <div
      className={`${lu.luRollStage} ${lu.luRollStage}--settled`}
      role="dialog"
      aria-label={`Resultado: ${originName(roll.city)}`}
    >
      <div className={lu.luRollRing} />
      <div className={lu.luRollDie}>
        <div>
          <D10Icon />
          <b>{roll.face}</b>
        </div>
      </div>
      <div className={lu.luRollShadow} />
      <div className={`${lu.luRollGain} ${handles.crRollCity}`}>
        {roll.city.name}
      </div>
      <p className={lu.luRollCap}>
        <b>{roll.face}</b> no dado.{' '}
        {offered
          ? 'Esta origem traz uma escolha.'
          : roll.city.slug === 'andarilho'
            ? 'Sem reino fixo: o personagem não nasceu em nenhuma das nove cidades.'
            : `A personagem nasceu em ${roll.city.name}.`}
      </p>
      <OriginAudit roll={roll} />
      <div className={lu.luDialogActs}>
        <LevelUpButton
          ref={continueRef}
          variant="primary"
          size="lg"
          onClick={onContinue}
        >
          {offered ? 'Ver a oferta' : 'Continuar'}
        </LevelUpButton>
      </div>
    </div>
  );
};

export default OriginRollStage;
