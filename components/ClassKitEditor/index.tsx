'use client';

import type { IClassView } from '@/lib/classView/types';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useClassKitEditor } from './useClassKitEditor';
import type { IScreenSheet } from '../ClassScreen/types';
import ClassScreen from '../ClassScreen';
import ConfirmModal from '../ConfirmModal';
import { CloseIcon } from '../Icons';
import PromptModal from '../PromptModal';
import { formFields } from './fields';
import ClassKitEditorHandles from './handles';
import '@/styles/components/classKitEditor.scss';

interface IProps {
  initialView: IClassView;
  sheets?: IScreenSheet[];
}

const titleOf = (target: string) => {
  if (target === 'class') return 'Editar classe';
  return target.startsWith('archetype:')
    ? 'Editar arquétipo'
    : 'Editar habilidade';
};

/** The 2.0 class screen with the staff pencils: texts and images. */
const ClassKitEditor = ({ initialView, sheets }: IProps) => {
  const handles = useCssHandles(ClassKitEditorHandles);
  const editor = useClassKitEditor(initialView);
  const { view, form, busy, notice, uploading } = editor;
  const idleLabel = uploading ? 'Enviando imagem…' : 'Salvar';

  return (
    <>
      <ClassScreen view={view} sheets={sheets} edit={editor.edit} />

      <PromptModal
        isOpen={form !== null}
        onClose={editor.closeForm}
        title={titleOf(form?.target ?? '')}
        confirmLabel={busy ? 'Salvando…' : idleLabel}
        fields={
          form
            ? formFields(
                form.target,
                form.values,
                handles.ckeRemoveArt,
                editor.trackUpload
              )
            : []
        }
        onSubmit={editor.submit}
        keepOpen
        busy={busy || uploading}
        error={editor.error}
        onDelete={form?.target === 'class' ? editor.askDelete : undefined}
        deleteLabel="Excluir classe"
      />

      <ConfirmModal
        isOpen={editor.reverting !== null}
        onClose={editor.closeRevert}
        onConfirm={editor.revert}
        title="Voltar ao texto do documento?"
        message="O que foi escrito na tela neste campo se perde."
        confirmLabel="Voltar ao documento"
      />

      <ConfirmModal
        isOpen={editor.deleting}
        onClose={editor.closeDelete}
        onConfirm={editor.removeClass}
        title={`Excluir a classe ${view.header.name}?`}
        message="A classe sai do site com tudo o que foi editado na tela. Fichas ligadas a ela ficam sem a classe."
      />

      {notice && (
        <div className={handles.ckeToast} role="alert">
          <p>{notice}</p>
          <button
            type="button"
            className={handles.ckeToastClose}
            aria-label="Fechar aviso"
            onClick={editor.dismissNotice}
          >
            <CloseIcon />
          </button>
        </div>
      )}
    </>
  );
};

export default ClassKitEditor;
