'use client';

import Image from 'next/image';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEmbedAutoHeight } from '@/hooks/useEmbedAutoHeight';
import { useAccountSwitcher } from './useAccountSwitcher';
import PasswordForm from '../PasswordForm';
import FieldsForm from '../FieldsForm';
import { buttonClass } from '../VaultButton';
import InlineNotice from '../InlineNotice';
import Spinner from '../Spinner';
import { PlusIcon, SlidersIcon, SwapIcon } from '../Icons';
import AccountSwitcherHandles from './handles';
import '@/styles/components/accountSwitcher.scss';

interface IProps {
  forumOrigin: string;
}

/** The forum's account menu, shown inside its `iframe.ifdb-contas`. */
const AccountSwitcher = ({ forumOrigin }: IProps) => {
  const handles = useCssHandles(AccountSwitcherHandles);
  const {
    view,
    busy,
    error,
    unlocking,
    cancelUnlock,
    authorise,
    codeSent,
    confirmCode,
    cancelCode,
    switchTo,
    disconnect,
    reload,
  } = useAccountSwitcher(forumOrigin);
  useEmbedAutoHeight(forumOrigin);

  const manage = (
    <a className={buttonClass('ghost')} href="/contas" target="_top">
      <SlidersIcon />
      Gerenciar
    </a>
  );
  const retry = (
    <button type="button" className={buttonClass('secondary')} onClick={reload}>
      Tentar de novo
    </button>
  );

  let content;
  if (view.state === 'loading') {
    content = (
      <div className={handles.swLoading}>
        <Spinner>Carregando suas contas…</Spinner>
      </div>
    );
  } else if (view.state === 'error') {
    content = (
      <>
        <InlineNotice tone="error">{view.message}</InlineNotice>
        <div className={handles.swFoot}>
          {retry}
          {manage}
        </div>
      </>
    );
  } else if (view.state === 'loggedOut') {
    content = (
      <>
        <p className={handles.swText}>
          Entre no fórum com uma das suas contas para abrir o menu de troca.
        </p>
        <div className={handles.swFoot}>{retry}</div>
      </>
    );
  } else if (view.state === 'disconnected') {
    content = (
      <>
        <p className={handles.swText}>
          Menu desconectado. Para terminar, desconecte também a página Contas.
        </p>
        <div className={handles.swFoot}>
          <a
            className={buttonClass('primary')}
            href="/contas?desconectar=1"
            target="_top"
          >
            Concluir em Contas
          </a>
        </div>
      </>
    );
  } else if (unlocking) {
    content = (
      <>
        <p className={handles.swText}>
          Para trocar para {unlocking.username} neste navegador, digite a senha
          dessa conta. É só na primeira vez.
        </p>
        <PasswordForm
          passwordLabel={`Senha da conta ${unlocking.username}`}
          submitLabel="Desbloquear e trocar"
          busy={busy}
          onSubmit={({ password }) => void switchTo(unlocking, password)}
          onCancel={cancelUnlock}
        />
      </>
    );
  } else if (view.state === 'none') {
    content = (
      <>
        <p className={handles.swText}>
          Você ainda não salvou contas. Com elas salvas, dá para trocar com um
          clique.
        </p>
        <div className={handles.swFoot}>
          <a className={buttonClass('primary')} href="/contas" target="_top">
            <PlusIcon />
            Adicionar contas
          </a>
        </div>
      </>
    );
  } else if (view.state === 'email') {
    content = (
      <>
        <p className={handles.swText}>
          Falta confirmar um e-mail para voltar a trocar de conta.
        </p>
        <div className={handles.swFoot}>
          <a className={buttonClass('primary')} href="/contas" target="_top">
            Confirmar e-mail
          </a>
        </div>
      </>
    );
  } else if (view.state === 'unauthorised' && codeSent) {
    content = (
      <>
        <p className={handles.swText}>
          Enviamos um código para {codeSent.email}. Digite para liberar o menu
          neste navegador.
        </p>
        <FieldsForm
          fields={[{ name: 'code', label: 'Código do e-mail', type: 'code' }]}
          submitLabel="Autorizar"
          busy={busy}
          cancelLabel="Pedir outro código"
          onSubmit={({ code }) => void confirmCode(code)}
          onCancel={cancelCode}
        />
        <div className={handles.swFoot}>{manage}</div>
      </>
    );
  } else if (view.state === 'unauthorised') {
    content = (
      <>
        <p className={handles.swText}>
          Digite a senha de uma conta salva para liberar o menu neste navegador;
          depois pedimos um código enviado ao seu e-mail. Essa conta fica
          liberada; as outras pedem a própria senha uma vez. Se o navegador é
          novo, autorize também em Gerenciar antes de trocar.
        </p>
        <PasswordForm
          passwordLabel="Senha de uma conta salva"
          submitLabel="Continuar"
          busy={busy}
          onSubmit={({ password }) => void authorise(password)}
        />
        <div className={handles.swFoot}>{manage}</div>
      </>
    );
  } else {
    content = (
      <>
        <ul className={handles.swList}>
          {view.accounts.map((account) => {
            const current = account.forumUserId === view.current;
            return (
              <li key={account.forumUserId}>
                <button
                  type="button"
                  className={handles.swItem}
                  onClick={() => void switchTo(account)}
                  disabled={current || busy}
                  aria-current={current ? 'true' : undefined}
                >
                  <span className={handles.swAvatar}>
                    {account.avatarUrl ? (
                      <Image
                        src={account.avatarUrl}
                        width={40}
                        height={40}
                        unoptimized
                        alt=""
                      />
                    ) : (
                      account.username.charAt(0).toUpperCase()
                    )}
                  </span>
                  <span className={handles.swName}>{account.username}</span>
                  <span className={handles.swHint}>
                    {current ? (
                      'atual'
                    ) : account.locked ? (
                      'bloqueada'
                    ) : (
                      <SwapIcon />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {view.accounts.length < 2 && (
          <p className={handles.swText}>Adicione outra conta para trocar.</p>
        )}
        <div className={handles.swFoot}>
          <a
            className={buttonClass('secondary')}
            href="/contas#adicionar"
            target="_top"
          >
            <PlusIcon />
            Adicionar
          </a>
          {manage}
          <button
            type="button"
            className={buttonClass('ghost')}
            onClick={() => void disconnect()}
            disabled={busy}
          >
            Desconectar este navegador
          </button>
        </div>
      </>
    );
  }

  return (
    <div className={handles.swPanel} aria-busy={busy}>
      <h1 className={handles.swTitle}>Trocar de conta</h1>
      {error && <InlineNotice tone="error">{error}</InlineNotice>}
      {content}
    </div>
  );
};

export default AccountSwitcher;
