'use client';

import { useId } from 'react';
import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { REASON_MAX } from '@/lib/adventureLedger';
import AdventureFrameHandles from '../../AdventureFrame/handles';
import { AlertIcon } from '../../Icons';
import LevelUpButton from '../../LevelUpButton';
import AdventureGrantHandles from '../handles';
import GrantReceiptHandles from './handles';

interface IProps {
  /** The lines of this entry (sources, people), above the reason. */
  children: ReactNode;
  reason: string;
  reasonRequired: boolean;
  reasonNote: string;
  reasonInvalid: boolean;
  onReason: (text: string) => void;
  /** The big number block and the plain summary under the reason. */
  total: ReactNode;
  summary: ReactNode;
  submitLabel: string;
  cancelLabel: string;
  hint: string;
  /** Marks the hint as an error (something blocks the submit). */
  hintError: boolean;
  saving: boolean;
  blocked: boolean;
  error: string;
  /** The adventure changed under the screen: reload before writing. */
  conflict: boolean;
  reloading: boolean;
  onReload: () => void;
  onSubmit: () => void;
  onCancel: () => void;
}

/** The side receipt: this entry's lines, reason, total and the footer. */
const GrantReceipt = ({
  children,
  reason,
  reasonRequired,
  reasonNote,
  reasonInvalid,
  onReason,
  total,
  summary,
  submitLabel,
  cancelLabel,
  hint,
  hintError,
  saving,
  blocked,
  error,
  conflict,
  reloading,
  onReload,
  onSubmit,
  onCancel,
}: IProps) => {
  const frame = useCssHandles(AdventureFrameHandles);
  const handles = useCssHandles(GrantReceiptHandles);
  const shared = useCssHandles(AdventureGrantHandles);
  const fieldId = useId();

  return (
    <aside className={frame.adventureFrameReceipt} aria-label="Lançamento">
      <div className={frame.adventureFrameReceiptIn}>
        <h3>Este lançamento</h3>
        {conflict && (
          <div className={shared.adventureGrantBanner} role="alert">
            <AlertIcon />
            <div>
              <b>A aventura mudou enquanto você preenchia.</b> Outro lançamento
              foi salvo ou o grupo mudou. Recarregue para ver a versão atual; o
              que você preencheu continua aqui.
              <div className={shared.adventureGrantBannerActs}>
                <LevelUpButton
                  variant="primary"
                  disabled={reloading}
                  onClick={onReload}
                >
                  {reloading ? 'Recarregando…' : 'Recarregar a aventura'}
                </LevelUpButton>
              </div>
            </div>
          </div>
        )}
        {children}
        <div className={handles.adventureGrantField}>
          <div className={handles.adventureGrantFieldTop}>
            <label htmlFor={fieldId}>
              Motivo · {reasonRequired ? 'obrigatório' : 'opcional'}
            </label>
            <em>
              {reason.length}/{REASON_MAX}
            </em>
          </div>
          <textarea
            id={fieldId}
            className={`${handles.adventureGrantTextarea}${
              reasonInvalid
                ? ` ${applyModifiers(handles.adventureGrantTextarea, 'bad')}`
                : ''
            }`}
            maxLength={REASON_MAX}
            aria-invalid={reasonInvalid}
            value={reason}
            onChange={(e) => onReason(e.target.value)}
          />
          <p className={handles.adventureGrantFieldNote}>{reasonNote}</p>
        </div>
        {total}
        <div className={frame.adventureFrameSummary}>{summary}</div>
        {error && (
          <p className={frame.adventureFrameError} role="alert">
            {error}
          </p>
        )}
      </div>
      <div className={frame.adventureFrameFoot}>
        <div
          className={`${frame.adventureFrameFootBtns} ${shared.adventureGrantFootBtns}`}
        >
          <LevelUpButton size="lg" disabled={saving} onClick={onCancel}>
            {cancelLabel}
          </LevelUpButton>
          <LevelUpButton
            variant="primary"
            size="lg"
            disabled={saving || blocked || conflict}
            onClick={onSubmit}
          >
            {saving ? 'Salvando…' : submitLabel}
          </LevelUpButton>
        </div>
        <small
          className={`${frame.adventureFrameFootHint}${
            hintError || conflict
              ? ` ${applyModifiers(frame.adventureFrameFootHint, 'error')}`
              : ''
          }`}
        >
          {conflict ? 'Recarregue antes de registrar.' : hint}
        </small>
      </div>
    </aside>
  );
};

export default GrantReceipt;
