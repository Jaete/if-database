'use client';

import { useState } from 'react';
import type { ISummon, TUse } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IInvokerContext } from '@/lib/summon/formula';
import InlineNotice from '../../InlineNotice';
import { addForm, moveForm, newId, removeForm, type IRemoval } from '../draft';
import { useFieldError } from '../formContext';
import { setVariant } from '../layers';
import type { IBestiary } from '../useBestiary';
import FormCard from './FormCard';
import FormsSectionHandles from './handles';

interface IProps {
  draft: ISummon;
  /** Editing only what one use says. */
  use?: TUse;
  bestiary: IBestiary;
  entries: boolean;
  openId: string | null;
  onOpen: (id: string | null) => void;
  onChange: (change: (draft: ISummon) => ISummon) => void;
  removals: IRemoval[];
  onRemoved: (removal: IRemoval) => void;
  /** Links per form id of the saved species. */
  usage: Record<string, number> | undefined;
  /** What reordering or removing could not keep as it was. */
  notes: string[];
  onNotes: (notes: string[]) => void;
  invoker: IInvokerContext;
  onUploading: (uploading: boolean) => void;
}

const FormsSection = ({
  draft,
  use,
  bestiary,
  entries,
  openId,
  onOpen,
  onChange,
  removals,
  onRemoved,
  usage,
  notes,
  onNotes,
  invoker,
  onUploading,
}: IProps) => {
  const handles = useCssHandles(FormsSectionHandles);
  const [blocked, setBlocked] = useState<{ id: string; reason: string }>();
  const listError = useFieldError('forms');

  return (
    <div className={handles.smfForms} data-path="forms">
      {listError && <InlineNotice tone="error">{listError}</InlineNotice>}
      {draft.forms.map((form, index) => (
        <FormCard
          key={form.id}
          draft={draft}
          use={use}
          bestiary={bestiary}
          users={usage?.[form.id] ?? 0}
          entries={entries}
          index={index}
          open={openId === form.id}
          onToggle={() => onOpen(openId === form.id ? null : form.id)}
          onChange={onChange}
          onMove={(step) => {
            const moved = moveForm(draft, index, step);
            onNotes(moved.notes);
            setBlocked(undefined);
            onChange(() => moved.draft);
          }}
          onRemove={() => {
            const removed = removeForm(draft, index, usage);
            if (!removed.ok) {
              setBlocked({ id: form.id, reason: removed.reason });
              return;
            }
            onNotes(removed.notes);
            setBlocked(undefined);
            onChange(() => removed.draft);
            onRemoved(removed.removal);
          }}
          blocked={blocked?.id === form.id ? blocked.reason : undefined}
          invoker={invoker}
          onUploading={onUploading}
        />
      ))}
      {notes.length > 0 && (
        <InlineNotice tone="info" onDismiss={() => onNotes([])}>
          {notes.join(' ')}
        </InlineNotice>
      )}
      {removals.length > 0 && (
        <p className={handles.smfFormsHint} role="status">
          {removals.length === 1
            ? `${removals[0].form.name || 'Forma sem nome'} sai ao salvar. Dá para desfazer no rodapé.`
            : `${removals.length} formas saem ao salvar. Dá para desfazer no rodapé.`}
        </p>
      )}
      {!use && (
        <>
          <button
            type="button"
            className={handles.smfFormsAdd}
            disabled={draft.forms.length >= 20}
            onClick={() => {
              const id = newId('forma');
              onChange((d) => addForm(d, id));
              onOpen(id);
            }}
          >
            Adicionar forma à linha principal
          </button>
          <button
            type="button"
            className={handles.smfFormsAdd}
            disabled={draft.forms.length >= 20}
            onClick={() => {
              const id = newId('forma');
              // A new mutation enters hidden.
              onChange((d) => {
                const origin = d.forms.filter((f) => !f.parentId).pop()?.id;
                const added = setVariant(
                  addForm(d, id, origin),
                  id,
                  'mutation'
                );
                return {
                  ...added,
                  forms: added.forms.map((f) =>
                    f.id === id ? { ...f, hidden: true } : f
                  ),
                };
              });
              onOpen(id);
            }}
          >
            Adicionar mutação ou alternativa
          </button>
          <p className={handles.smfFormsHint}>
            A forma nova herda tudo da anterior. Mutação nova já entra oculta:
            revele quando decidir registrá-la.
          </p>
        </>
      )}
    </div>
  );
};

export default FormsSection;
