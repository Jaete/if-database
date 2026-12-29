'use client';

import { useState } from 'react';
import type { ISummonView } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { hiddenFormIds, lineageOf } from '@/lib/summon/tree';
import InlineNotice from '../../InlineNotice';
import { LockIcon } from '../../Icons';
import RevealDialog from '../RevealDialog';
import StaffPanelHandles from './handles';

interface IProps {
  summon: ISummonView;
  formId: string;
  onFormChange: (formId: string) => void;
  /** Without it the panel only informs. */
  onSetHidden?: (formId: string, hidden: boolean) => Promise<void>;
}

/** What only the staff reads about a form, and revealing or hiding it. */
const StaffPanel = ({ summon, formId, onFormChange, onSetHidden }: IProps) => {
  const handles = useCssHandles(StaffPanelHandles);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { forms } = summon;
  const index = forms.findIndex((f) => f.id === formId);
  const form = forms[index];
  if (!form) return null;

  const concealed = hiddenFormIds(forms).has(formId);
  const by = concealed
    ? lineageOf(forms, index)
        .reverse()
        .find((f) => f.hidden)
    : undefined;
  if (!by && !form.staffNotes && !form.variant) return null;

  const write = async (hidden: boolean) => {
    setBusy(true);
    setError('');
    try {
      await onSetHidden!(formId, hidden);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível salvar.');
    } finally {
      setBusy(false);
      setAsking(false);
    }
  };

  return (
    <section
      className={`${handles.summonStaff}${concealed ? ` ${applyModifiers(handles.summonStaff, 'hidden')}` : ''}`}
      aria-label="Só a staff vê"
    >
      <h3>
        <LockIcon />
        Só a staff vê
      </h3>
      <p>
        {!by
          ? `${form.name} está no compêndio: todos os jogadores leem${summon.status === 'draft' ? ' quando a espécie for publicada' : ''}.`
          : by.id === formId
            ? `${form.name} está oculta. Para os jogadores, ela não existe.`
            : `${form.name} está oculta porque vem de ${by.name}, que está oculta.`}
      </p>
      {form.staffNotes && (
        <div className={handles.summonStaffNote}>
          <b>Notas da staff</b>
          <p>{form.staffNotes}</p>
        </div>
      )}
      {error && <InlineNotice tone="error">{error}</InlineNotice>}
      <div className={handles.summonStaffActions}>
        {by && by.id !== formId ? (
          <button
            type="button"
            className={handles.summonStaffButton}
            onClick={() => onFormChange(by.id)}
          >
            Ir para {by.name}
          </button>
        ) : (
          onSetHidden &&
          // The first form cannot be hidden.
          index > 0 && (
            <button
              type="button"
              className={`${handles.summonStaffButton}${by ? ` ${applyModifiers(handles.summonStaffButton, 'main')}` : ''}`}
              disabled={busy}
              onClick={() => (by ? setAsking(true) : write(true))}
            >
              {by ? 'Revelar no compêndio' : 'Ocultar de novo'}
            </button>
          )
        )}
      </div>
      {asking && (
        <RevealDialog
          summon={summon}
          formId={formId}
          busy={busy}
          onConfirm={() => write(false)}
          onClose={() => setAsking(false)}
        />
      )}
    </section>
  );
};

export default StaffPanel;
