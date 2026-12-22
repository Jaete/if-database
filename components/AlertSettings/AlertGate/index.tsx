'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { buttonClass } from '../button';
import PageState from '../../PageState';
import { AlertIcon, LockIcon } from '../../Icons';
import AlertGateHandles from './handles';
import '@/styles/components/alertGate.scss';

interface IProps {
  view: 'unverified' | 'verifying' | 'error';
  /** Set when the forum confirmation came back with a failure. */
  proofMessage: string | null;
  onConfirm: () => void;
  onDismiss: () => void;
  onRetry: () => void;
}

/** The whole-page states that stand in for the settings. */
const AlertGate = ({
  view,
  proofMessage,
  onConfirm,
  onDismiss,
  onRetry,
}: IProps) => {
  const handles = useCssHandles(AlertGateHandles);
  let content;

  if (view === 'error') {
    content = (
      <PageState
        icon={<AlertIcon />}
        tone="error"
        title="Não foi possível carregar seus avisos"
        text="Confira a conexão e tente de novo. Suas escolhas não mudaram e o sino do fórum continua funcionando."
      >
        <button
          type="button"
          className={buttonClass('secondary')}
          onClick={onRetry}
        >
          Tentar de novo
        </button>
      </PageState>
    );
  } else if (view === 'verifying') {
    content = (
      <div role="status">
        <PageState
          icon={<span className={handles.avSpinner} aria-hidden="true" />}
          title="Confirmando sua conta"
          text="Estamos conferindo o código no seu perfil do fórum. Leva alguns segundos."
        />
      </div>
    );
  } else if (proofMessage) {
    content = (
      <PageState
        icon={<AlertIcon />}
        tone="error"
        title="Não deu para confirmar sua conta"
        text={proofMessage}
      >
        <button
          type="button"
          className={buttonClass('primary')}
          onClick={onConfirm}
        >
          Tentar de novo
        </button>
        <button
          type="button"
          className={buttonClass('ghost')}
          onClick={onDismiss}
        >
          Agora não
        </button>
      </PageState>
    );
  } else {
    content = (
      <PageState
        icon={<LockIcon />}
        title="Confirme sua conta do fórum"
        text="Os avisos vêm das aventuras da sua conta do fórum. Antes de mandá-los para fora, precisamos ter certeza de que ela é sua."
      >
        <ol className={handles.avGateSteps}>
          <li>Você vai para o fórum, já com a sua conta aberta.</li>
          <li>Ele grava um código temporário no seu perfil.</li>
          <li>Conferimos o código e você volta para cá.</li>
        </ol>
        <button
          type="button"
          className={buttonClass('primary')}
          onClick={onConfirm}
        >
          Confirmar minha conta do fórum
        </button>
        <p>O sino do fórum funciona sem isto.</p>
      </PageState>
    );
  }

  return <div className={handles.avGate}>{content}</div>;
};

export default AlertGate;
