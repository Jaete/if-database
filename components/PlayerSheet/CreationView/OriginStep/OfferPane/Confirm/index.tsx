'use client';

import { useRef, type ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpViewHandles from '../../../../LevelUpView/handles';
import { useDialogFocus } from '../../../../LevelUpView/useDialogFocus';
import { useEscape } from '../../useEscape';

interface IProps {
  accept: boolean;
  name: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  children: ReactNode;
}

const Confirm = ({
  accept,
  name,
  busy,
  onCancel,
  onConfirm,
  children,
}: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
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
        aria-labelledby="cr-offer-title"
      >
        <h3 id="cr-offer-title">
          {accept ? 'Aceitar' : 'Recusar'} a evolução {name}?
        </h3>
        <ul className={lu.luWarnList}>{children}</ul>
        <div className={lu.luDialogActs}>
          <LevelUpButton onClick={onCancel} disabled={busy}>
            Voltar
          </LevelUpButton>
          <LevelUpButton
            variant={accept ? 'primary' : 'danger'}
            size="lg"
            busy={busy}
            onClick={onConfirm}
          >
            {accept ? 'Aceitar' : 'Recusar'}
          </LevelUpButton>
        </div>
      </div>
    </div>
  );
};

export default Confirm;
