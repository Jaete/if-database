'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useCssHandles } from '@/hooks/useCssHandles';
import { vaultMessage } from '@/lib/vaultScreen';
import { useConfirmLink } from './useConfirmLink';
import ConfirmModal from '../../ConfirmModal';
import InlineNotice from '../../InlineNotice';
import PageState from '../../PageState';
import Spinner from '../../Spinner';
import { AlertIcon, CheckIcon, LockIcon } from '../../Icons';
import { buttonClass } from '../../VaultButton';
import ConfirmLinkHandles from './handles';
import '@/styles/components/accountVault.scss';

interface IProps {
  forumOrigin: string;
}

/** `/contas/confirmar`: account B proved itself; one click writes the link. */
const ConfirmLink = ({ forumOrigin }: IProps) => {
  const handles = useCssHandles(ConfirmLinkHandles);
  const { view, busy, error, link, cancel, prove, retry } =
    useConfirmLink(forumOrigin);
  const [takingOver, setTakingOver] = useState(false);

  const back = (
    <Link className={buttonClass('secondary')} href="/contas">
      Ir para Contas
    </Link>
  );
  const cancelButton = (
    <button
      type="button"
      className={buttonClass('ghost')}
      onClick={() => void cancel()}
      disabled={busy}
    >
      Cancelar pedido
    </button>
  );
  const proveButton = (
    <button type="button" className={buttonClass('primary')} onClick={prove}>
      Confirmar a conta logada no fórum
    </button>
  );

  let content;
  if (view.state === 'loading') {
    content = <Spinner>Conferindo a conta…</Spinner>;
  } else if (view.state === 'done') {
    content = (
      <PageState
        icon={<CheckIcon />}
        title={`${view.name} vinculada`}
        text="A conta já aparece no menu de troca do fórum."
      >
        {back}
        <a className={buttonClass('primary')} href={`${forumOrigin}/forum`}>
          Voltar ao fórum
        </a>
      </PageState>
    );
  } else if (view.state === 'cancelled') {
    content = (
      <PageState icon={<CheckIcon />} title="Pedido cancelado">
        {back}
      </PageState>
    );
  } else if (view.state === 'error') {
    content = (
      <PageState
        icon={<AlertIcon />}
        tone="error"
        title="Não há o que confirmar aqui"
        text={vaultMessage(view.code)}
      >
        {view.code === 'sem_prova' && proveButton}
        {view.code !== 'sem_prova' && view.code !== 'sem_pendencia' && (
          <button
            type="button"
            className={buttonClass('secondary')}
            onClick={() => void retry()}
          >
            Tentar de novo
          </button>
        )}
        {back}
      </PageState>
    );
  } else {
    const { typedName, provenName, matches, alreadyHere, inOtherGroup } =
      view.preview;
    if (!matches) {
      content = (
        <PageState
          icon={<AlertIcon />}
          tone="error"
          title="A conta não confere"
          text={`Você digitou ${typedName}, mas a conta confirmada no fórum é ${provenName}. Entre no fórum como ${typedName} e confirme de novo.`}
        >
          {proveButton}
          {cancelButton}
        </PageState>
      );
    } else if (inOtherGroup) {
      content = (
        <PageState
          icon={<LockIcon />}
          title={`${provenName} está em outro grupo`}
          text="Uma conta só pode estar em um grupo. Como você acabou de provar que ela é sua, pode tirá-la de lá e vinculá-la aqui."
        >
          <button
            type="button"
            className={buttonClass('primary')}
            onClick={() => setTakingOver(true)}
            disabled={busy}
          >
            Remover do outro grupo e vincular
          </button>
          {cancelButton}
        </PageState>
      );
    } else {
      content = (
        <PageState
          icon={<LockIcon />}
          title={
            alreadyHere
              ? `Atualizar a senha de ${provenName}?`
              : `Vincular ${provenName}?`
          }
          text={
            alreadyHere
              ? 'Esta conta já está na sua lista. A senha que você digitou substitui a salva.'
              : 'A conta foi confirmada e a senha digitada será guardada.'
          }
        >
          <button
            type="button"
            className={buttonClass('primary')}
            onClick={() => void link(false)}
            disabled={busy}
          >
            {alreadyHere ? 'Atualizar senha' : `Vincular ${provenName}`}
          </button>
          {cancelButton}
        </PageState>
      );
    }
  }

  return (
    <div className={handles.cvConfirm} aria-busy={busy}>
      {error && <InlineNotice tone="error">{error}</InlineNotice>}
      {content}
      <ConfirmModal
        isOpen={takingOver}
        title="Tirar do outro grupo?"
        message="A conta deixa o outro grupo e a senha salva lá é apagada."
        confirmLabel="Remover e vincular"
        onConfirm={() => void link(true)}
        onClose={() => setTakingOver(false)}
      />
    </div>
  );
};

export default ConfirmLink;
