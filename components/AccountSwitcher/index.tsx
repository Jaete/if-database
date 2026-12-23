'use client';

import Image from 'next/image';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEmbedAutoHeight } from '@/hooks/useEmbedAutoHeight';
import { useAccountSwitcher } from './useAccountSwitcher';
import PasswordForm from '../AccountVault/PasswordForm';
import { buttonClass } from '../AccountVault/button';
import InlineNotice from '../InlineNotice';
import Spinner from '../Spinner';
import { PlusIcon, SlidersIcon, SwapIcon } from '../Icons';
import AccountSwitcherHandles from './handles';
import '@/styles/components/accountVault.scss';
import '@/styles/components/accountSwitcher.scss';

interface IProps {
  forumOrigin: string;
}

/** The forum's account menu, shown inside its `iframe.ifdb-contas`. */
const AccountSwitcher = ({ forumOrigin }: IProps) => {
  const handles = useCssHandles(AccountSwitcherHandles);
  const { view, busy, error, authorise, switchTo, reload } =
    useAccountSwitcher(forumOrigin);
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
  } else if (view.state === 'unauthorised') {
    content = (
      <>
        <p className={handles.swText}>
          Digite a senha de uma conta salva para liberar o menu neste navegador.
          Se o navegador é novo, autorize também em Gerenciar antes de trocar.
        </p>
        <PasswordForm
          passwordLabel="Senha de uma conta salva"
          submitLabel="Autorizar"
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
                    {current ? 'atual' : <SwapIcon />}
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
