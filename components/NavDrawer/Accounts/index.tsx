'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useAccounts } from './useAccounts';
import { ChevronUpIcon, SlidersIcon, SwapIcon } from '../../Icons';
import NavDrawerHandles from '../handles';
import AccountsHandles from './handles';
import '@/styles/components/navAccounts.scss';

interface IProps {
  /** Forum account of the session; without it there is nothing to switch. */
  currentId?: number;
  /** Avatar and name of the session. */
  children: ReactNode;
}

/** The drawer's account block, which opens the saved forum accounts above it. */
const Accounts = ({ currentId, children }: IProps) => {
  const drawer = useCssHandles(NavDrawerHandles);
  const handles = useCssHandles(AccountsHandles);
  const { open, toggle, view, busy, error, switchTo } = useAccounts();

  if (!currentId) return <div className={drawer.navAccount}>{children}</div>;

  return (
    <>
      {open && (
        <div
          id="nav-accounts"
          className={handles.navAccounts}
          aria-busy={busy || view.state === 'loading'}
        >
          {view.state === 'loading' && (
            <p className={handles.navAccountsNote}>Carregando suas contas…</p>
          )}
          {(view.state === 'error' || view.state === 'setup') && (
            <p className={handles.navAccountsNote}>{view.message}</p>
          )}
          {view.state === 'ready' &&
            view.accounts.map((account) => {
              const current = account.forumUserId === view.current;
              const blocked = account.locked || account.unverified;
              return (
                <button
                  key={account.forumUserId}
                  type="button"
                  className={handles.navAccountsRow}
                  onClick={() => switchTo(account.forumUserId)}
                  disabled={current || blocked || busy}
                  aria-current={current ? 'true' : undefined}
                >
                  {account.avatarUrl ? (
                    // Forum CDN, like the avatar below.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={account.avatarUrl}
                      alt=""
                      className={handles.navAccountsAvatar}
                    />
                  ) : (
                    <span className={handles.navAccountsAvatar}>
                      {account.username.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className={handles.navAccountsName}>
                    {account.username}
                  </span>
                  <span className={handles.navAccountsHint}>
                    {current ? (
                      'atual'
                    ) : account.locked ? (
                      'bloqueada'
                    ) : account.unverified ? (
                      'não confirmada'
                    ) : (
                      <SwapIcon />
                    )}
                  </span>
                </button>
              );
            })}
          {error && (
            <p className={handles.navAccountsError} role="alert">
              {error}
            </p>
          )}
          <Link
            href="/contas"
            prefetch={false}
            className={handles.navAccountsManage}
          >
            <SlidersIcon />
            Gerenciar contas
          </Link>
        </div>
      )}
      <button
        type="button"
        className={`${drawer.navAccount} ${drawer.navAccountToggle}`}
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? 'nav-accounts' : undefined}
        title="Trocar de conta"
      >
        {children}
        <ChevronUpIcon className={drawer.navAccountChevron} />
      </button>
    </>
  );
};

export default Accounts;
