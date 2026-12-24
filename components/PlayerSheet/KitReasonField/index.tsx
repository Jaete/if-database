'use client';

import { useId } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import KitFlowHandles from '../KitFlow/handles';

/** What a staff pick over a locked option is justified with. */
export interface IStaffPick {
  reason: string;
  onReason: (text: string) => void;
}

interface IProps {
  staff: IStaffPick;
}

const KitReasonField = ({ staff }: IProps) => {
  const handles = useCssHandles(KitFlowHandles);
  const id = useId();
  return (
    <label className={handles.kfReasonField} htmlFor={id}>
      Justificativa da staff
      <input
        id={id}
        type="text"
        maxLength={200}
        value={staff.reason}
        placeholder="Por que usar mesmo assim"
        onChange={(e) => staff.onReason(e.target.value)}
      />
    </label>
  );
};

export default KitReasonField;
