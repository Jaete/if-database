'use client';

import { useCallback, useState } from 'react';
import type { ISummon, ISummonView } from '@/db/summons/summon';
import { toEditable } from './draft';
import Editor from './Editor';
import type { ISummonFormState } from './useSummonEditForm';
import '@/styles/components/summonEditForm.scss';
// The image fields borrow the input of the prompt modal.
import '@/styles/components/promptModal.scss';

interface IProps {
  entity?: ISummonView;
  mode: 'create' | 'edit';
  externalFormData?: ISummon;
  /** What the tab held when it was opened. */
  openedFormData?: ISummon;
  onFormDataChange?: (data: ISummon) => void;
  onClose: () => void;
  /** Closing by the person's choice, which may ask first; else `onClose`. */
  onCancel?: () => void;
  onStateChange?: (state: ISummonFormState) => void;
}

/** The staff form of a species, to create and to edit. */
const SummonEditForm = ({
  entity,
  mode,
  externalFormData,
  openedFormData,
  onFormDataChange,
  onClose,
  onCancel,
  onStateChange,
}: IProps) => {
  // Data from another tab starts the form again; its own echo does not.
  const [seen, setSeen] = useState({ data: externalFormData, turn: 0 });
  if (seen.data !== externalFormData) {
    setSeen({ data: externalFormData, turn: seen.turn + 1 });
  }
  const [fallback] = useState(() => (entity ? toEditable(entity) : undefined));
  const initial = externalFormData ?? fallback;
  const sync = useCallback(
    (data: ISummon) => {
      setSeen((current) => ({ ...current, data }));
      onFormDataChange?.(data);
    },
    [onFormDataChange]
  );

  if (!initial) return null;
  return (
    <Editor
      key={seen.turn}
      initial={initial}
      opened={openedFormData}
      mode={mode}
      onClose={onClose}
      onCancel={onCancel}
      onStateChange={onStateChange}
      onChange={onFormDataChange ? sync : undefined}
    />
  );
};

export default SummonEditForm;
