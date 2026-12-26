'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import {
  useKitPicks,
  type IKitStaffOptions,
} from '../../KitPickLayer/useKitPicks';
import HeaderHandles from '../handles';

interface IProps {
  playerId: string;
  /** Maximum in the draft. */
  max: number;
  onApply: (rule: number) => void;
}

/** Tells the staff when the maximum is not the one the rules give. */
const ManaRule = ({ playerId, max, onApply }: IProps) => {
  const handles = useCssHandles(HeaderHandles);
  const { data } = useKitPicks<IKitStaffOptions>(playerId, true, null);
  const rule = data?.manaByRule ?? null;
  if (rule === null || rule === max) return null;
  return (
    <span className={handles.sheetResourceNote}>
      Pela regra seria {rule}.{' '}
      <button
        type="button"
        className={handles.sheetResourceRule}
        onClick={() => onApply(rule)}
      >
        Voltar ao da regra
      </button>
    </span>
  );
};

export default ManaRule;
