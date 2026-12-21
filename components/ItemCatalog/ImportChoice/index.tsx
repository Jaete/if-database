'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import {
  BbcodeIcon,
  ForumIcon,
  SheetManyIcon,
  SheetOneIcon,
} from '../../Icons';
import Modal from '../../Modal';
import ImportChoiceHandles from './handles';
import '@/styles/components/itemImportChoice.scss';

interface IProps {
  isOpen: boolean;
  onClose: () => void;
  // Ausente quando a seção não vem do fórum (do app ou criada pela staff).
  onForum?: () => void;
  onSingle: () => void;
  onMany: () => void;
  onBbcode: () => void;
}

/** As mesmas opções do menu "Importar", em cartões num modal. */
const ImportChoice = ({
  isOpen,
  onClose,
  onForum,
  onSingle,
  onMany,
  onBbcode,
}: IProps) => {
  const handles = useCssHandles(ImportChoiceHandles);

  const option = (
    icon: ReactNode,
    title: string,
    hint: string,
    go: () => void
  ) => (
    <button
      type="button"
      className={handles.itemImpChoiceOption}
      onClick={() => {
        onClose();
        go();
      }}
    >
      <span className={handles.itemImpChoiceIcon}>{icon}</span>
      <span className={handles.itemImpChoiceTitle}>{title}</span>
      <small className={handles.itemImpChoiceHint}>{hint}</small>
    </button>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="De onde vêm os itens?"
      eyebrow="Importar"
    >
      <div className={handles.itemImpChoice}>
        <p className={handles.itemImpChoiceLead}>
          Escolha a origem. Em todas, a prévia mostra tudo antes de gravar.
        </p>
        {onForum &&
          option(
            <ForumIcon />,
            'Do fórum',
            'Lojas do Mercado, com o tópico atual',
            onForum
          )}
        {option(
          <SheetOneIcon />,
          'Um item da planilha',
          'A planilha inteira vira um item',
          onSingle
        )}
        {option(
          <SheetManyIcon />,
          'Vários itens da planilha',
          'Uma linha por item',
          onMany
        )}
        {option(
          <BbcodeIcon />,
          'De BBCode',
          'Post com tabela [table]',
          onBbcode
        )}
      </div>
    </Modal>
  );
};

export default ImportChoice;
