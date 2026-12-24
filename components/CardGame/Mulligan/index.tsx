'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import MulliganHandles from './handles';

interface IProps {
  youStart: boolean;
  canMulligan: boolean;
  onKeep: () => void;
  onMulligan: () => void;
}

/** The opening hand lies on the table; keep it or ask for another. */
const Mulligan = ({ youStart, canMulligan, onKeep, onMulligan }: IProps) => {
  const handles = useCssHandles(MulliganHandles);

  return (
    <div className={handles.cardGameMulligan}>
      <p className={handles.cardGameMulliganTitle}>
        {youStart ? 'Você começa.' : 'O Encapuzado começa.'} Fica com essa mão?
      </p>
      <div className={handles.cardGameMulliganActions}>
        <button
          type="button"
          className={handles.cardGameMulliganButton}
          onClick={onKeep}
        >
          Ficar com a mão
        </button>
        <button
          type="button"
          className={`${handles.cardGameMulliganButton} ${applyModifiers(
            handles.cardGameMulliganButton,
            'other'
          )}`}
          disabled={!canMulligan}
          onClick={onMulligan}
        >
          {canMulligan ? 'Trocar a mão (uma vez)' : 'Troca já usada'}
        </button>
      </div>
    </div>
  );
};

export default Mulligan;
