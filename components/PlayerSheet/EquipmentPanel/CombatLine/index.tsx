'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import {
  copyLabel,
  copyTitle,
  damageOf,
  type SlotRead,
} from '@/lib/sheetItems';
import { DASH } from '../../sheetData';
import CombatLineHandles from './handles';

interface IProps {
  /** A CA como foi digitada na ficha (`combat.ac.value`). */
  ac: string | number | undefined;
  hand: SlotRead;
}

/**
 * A linha de combate do topo. Só reserva o lugar da CA e do dano calculados
 * pelo equipamento (fase 4): hoje mostra a CA digitada e o dano da arma como
 * texto do item, sem fazer conta nenhuma.
 */
const CombatLine = ({ ac, hand }: IProps) => {
  const handles = useCssHandles(CombatLineHandles);

  let weapon = (
    <>
      <span className={handles.sheetCombatValue}>Desarmado</span>
      <span className={handles.sheetCombatHint}>
        Nenhuma arma na mão principal
      </span>
    </>
  );
  if (hand.kind === 'copy') {
    const damage = damageOf(hand.copy.snapshot, hand.copy.refine);
    weapon = damage ? (
      <>
        <span className={handles.sheetCombatValue}>{damage}</span>
        <span className={handles.sheetCombatHint}>{copyLabel(hand.copy)}</span>
      </>
    ) : (
      <>
        <span className={handles.sheetCombatValue}>{copyTitle(hand.copy)}</span>
        <span className={handles.sheetCombatHint}>sem fórmula de dano</span>
      </>
    );
  } else if (hand.kind === 'legacy') {
    weapon = (
      <>
        <span className={handles.sheetCombatValue}>{hand.name}</span>
        <span className={handles.sheetCombatHint}>texto da ficha antiga</span>
      </>
    );
  }

  return (
    <div className={handles.sheetCombat} role="group" aria-label="Combate">
      <div className={handles.sheetCombatCell}>
        <span className={handles.sheetCombatCap}>CA</span>
        <span className={handles.sheetCombatValue}>
          {ac ?? DASH}
          <small> digitada</small>
        </span>
      </div>
      <div className={handles.sheetCombatCell}>
        <span className={handles.sheetCombatCap}>Arma em mãos</span>
        {weapon}
      </div>
      <span
        className={handles.sheetCombatPhase}
        title="A CA e o dano calculados pelo equipamento chegam na fase 4"
      >
        Cálculo pelo equipamento · fase 4
      </span>
    </div>
  );
};

export default CombatLine;
