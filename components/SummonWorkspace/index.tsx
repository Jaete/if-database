'use client';

import { useMemo } from 'react';
import type { ISummon, ISummonView } from '@/db/summons/summon';
import { useCssHandles } from '@/hooks/useCssHandles';
import ConfirmModal from '../ConfirmModal';
import type { IEntityFormProps } from '../EntityGrid';
import SummonEditForm from '../SummonEditForm';
import { EMPTY_SUMMON, toDraft } from '../SummonEditForm/draft';
import SummonGrid from '../SummonGrid';
import TabBar from '../TabBar';
import { useSummonWorkspace } from './useSummonWorkspace';
import SummonWorkspaceHandles from './handles';

/** The species screen: the grid, its tabs and the unsaved-changes question. */
const SummonWorkspace = () => {
  const handles = useCssHandles(SummonWorkspaceHandles);
  const {
    onStateChange,
    saving,
    asking,
    beforeCloseForm,
    beforeCloseTab,
    confirm,
    cancel,
  } = useSummonWorkspace();

  const form = useMemo(
    () => ({
      render: (props: IEntityFormProps<ISummonView, ISummon>) => (
        <SummonEditForm {...props} onStateChange={onStateChange} />
      ),
      toFormData: toDraft,
      emptyForm: EMPTY_SUMMON,
    }),
    [onStateChange]
  );

  return (
    <div className={handles.summonWorkspace}>
      <SummonGrid form={form} beforeCloseForm={beforeCloseForm} />
      <TabBar beforeClose={beforeCloseTab} locked={saving || asking} />
      {/* Mounted only while asking, so that it lands on top of the form. */}
      {asking && (
        <ConfirmModal
          isOpen
          title="Descartar alterações?"
          message="Há mudanças que não foram salvas. Se fechar agora, elas se perdem."
          confirmLabel="Descartar e fechar"
          cancelLabel="Continuar editando"
          onConfirm={confirm}
          onClose={cancel}
        />
      )}
    </div>
  );
};

export default SummonWorkspace;
