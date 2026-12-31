'use client';

import type { IClassView } from '@/lib/classView/types';
import { isActivationField } from '@/lib/classKitEdits';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useClassKitEditor } from './useClassKitEditor';
import type { IScreenSheet } from '../ClassScreen/types';
import ClassScreen from '../ClassScreen';
import ConfirmModal from '../ConfirmModal';
import { CloseIcon } from '../Icons';
import Modal from '../Modal';
import PromptModal from '../PromptModal';
import { formFields } from './fields';
import PowerForm from './PowerForm';
import ClassKitEditorHandles from './handles';
import '@/styles/components/classKitEditor.scss';

interface IProps {
  initialView: IClassView;
  sheets?: IScreenSheet[];
}

const titleOf = (target: string, name?: string) => {
  if (name) return `Editar ${name}`;
  return target === 'class' ? 'Editar classe' : 'Editar arquétipo';
};

/** The 2.0 class screen with the staff pencils: texts, images and use. */
const ClassKitEditor = ({ initialView, sheets }: IProps) => {
  const handles = useCssHandles(ClassKitEditorHandles);
  const editor = useClassKitEditor(initialView);
  const { view, form, ability, busy, notice, uploading } = editor;
  const promptForm = form && !ability ? form : null;
  const idleLabel = uploading ? 'Enviando imagem…' : 'Salvar';

  return (
    <>
      <ClassScreen view={view} sheets={sheets} edit={editor.edit} />

      <PromptModal
        isOpen={promptForm !== null}
        onClose={editor.closeForm}
        title={titleOf(form?.target ?? '', form?.only?.name)}
        confirmLabel={busy ? 'Salvando…' : idleLabel}
        fields={
          promptForm
            ? formFields(
                promptForm.target,
                promptForm.values,
                handles.ckeRemoveArt,
                editor.trackUpload,
                promptForm.only?.fields
              )
            : []
        }
        onSubmit={editor.submit}
        keepOpen
        busy={busy || uploading}
        error={editor.error}
        onDelete={
          form?.target === 'class' && !form.only ? editor.askDelete : undefined
        }
        deleteLabel="Excluir classe"
      />

      <Modal
        isOpen={ability !== null}
        onClose={editor.closeForm}
        title="Editar habilidade"
        eyebrow={
          ability ? `${ability.values.name}, ${ability.from}` : undefined
        }
        variant="sheet"
      >
        {ability && (
          <PowerForm
            {...ability}
            busy={busy}
            error={editor.error}
            onSubmit={editor.submit}
            onCancel={editor.closeForm}
          />
        )}
      </Modal>

      <ConfirmModal
        isOpen={editor.reverting !== null}
        onClose={editor.closeRevert}
        onConfirm={editor.revert}
        title="Voltar ao texto do documento?"
        message={
          editor.reverting && isActivationField(editor.reverting)
            ? 'O que foi escrito na tela sobre a ativação (tipos, junção, variação e característica) se perde.'
            : 'O que foi escrito na tela neste campo se perde.'
        }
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
