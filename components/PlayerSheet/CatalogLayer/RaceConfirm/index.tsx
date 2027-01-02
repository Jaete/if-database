'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import ConfirmModal from '../../../ConfirmModal';
import type { ITrayInfo } from '../types';
import RaceConfirmHandles from './handles';
import '@/styles/components/raceConfirm.scss';

interface IProps {
  isOpen: boolean;
  tray: ITrayInfo;
  /** Mestiço grants that the switch takes off the sheet. */
  grantsLeaving: string[];
  inCreation: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

/** The last look at a race choice before it goes into the sheet's draft. */
const RaceConfirm = ({
  isOpen,
  tray,
  grantsLeaving,
  inCreation,
  onClose,
  onConfirm,
}: IProps) => {
  const handles = useCssHandles(RaceConfirmHandles);
  const removes = [
    ...tray.removes.map((r) => (r.hint ? `${r.text} (${r.hint})` : r.text)),
    ...grantsLeaving,
  ];

  return (
    <ConfirmModal
      isOpen={isOpen}
      onClose={onClose}
      onConfirm={onConfirm}
      title="Confirmar a raça"
      message={`Escolher ${tray.after}?`}
      confirmLabel="Confirmar"
      variant={tray.danger ? 'danger' : 'primary'}
    >
      <p className={handles.raceConfirmChange}>
        {tray.before} <span aria-hidden="true">→</span> <b>{tray.after}</b>
      </p>
      {removes.length > 0 && (
        <div className={handles.raceConfirmGroup}>
          <span className={handles.raceConfirmTitle}>Sai da ficha</span>
          <ul>
            {removes.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </div>
      )}
      {tray.warnings.length > 0 && (
        <ul className={handles.raceConfirmWarn}>
          {tray.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}
      <p className={handles.raceConfirmNote}>
        {inCreation
          ? 'Você ainda pode trocar a raça antes de enviar a ficha.'
          : 'Isto muda só o rascunho: nada é gravado até você salvar a ficha.'}
      </p>
    </ConfirmModal>
  );
};

export default RaceConfirm;
