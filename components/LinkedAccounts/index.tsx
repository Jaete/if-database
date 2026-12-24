'use client';

import Image from 'next/image';
import { useId, useState } from 'react';
import type { ILinkedAccount, ILinkedGroup } from '@/lib/linkedAccounts';
import { useCssHandles } from '@/hooks/useCssHandles';
import { filterGroups } from '@/lib/linkedAccounts';
import { plural } from '@/lib/plural';
import { roleLabel } from '@/lib/roles';
import { SearchIcon } from '../Icons';
import LinkedAccountsHandles from './handles';
import '@/styles/components/linkedAccounts.scss';

interface IProps {
  groups: ILinkedGroup[];
}

// Fixed time zone: server and browser must render the same text.
const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

/** `/contas-vinculadas`: read-only list of linked forum accounts (admins). */
const LinkedAccounts = ({ groups }: IProps) => {
  const handles = useCssHandles(LinkedAccountsHandles);
  const searchId = useId();
  const [query, setQuery] = useState('');
  const shown = filterGroups(groups, query);
  const accounts = shown.reduce((sum, g) => sum + g.accounts.length, 0);

  // Accounts arrive oldest first: the first one registered is taken as the
  // person's main account.
  const renderAccount = (account: ILinkedAccount, index: number) => (
    <li
      key={account.forumUserId}
      className={`${handles.linkedRow}${index === 0 ? ` ${handles.linkedRow}--main` : ''}`}
    >
      <span className={handles.linkedAvatar} aria-hidden="true">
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
      <span className={handles.linkedWho}>
        <a
          className={handles.linkedName}
          href={account.profileUrl}
          target="_blank"
          rel="noreferrer"
        >
          {account.username}
        </a>
        {index === 0 && (
          <span className={handles.linkedBadge}>Conta principal</span>
        )}
        {account.role && (
          <span className={handles.linkedRole}>{roleLabel(account.role)}</span>
        )}
      </span>
      <span className={handles.linkedMeta}>
        <span>{account.hasPassword ? 'Senha salva' : 'Sem senha salva'}</span>
        <span>
          {account.lastUsedAt
            ? `Último uso em ${formatDate(account.lastUsedAt)}`
            : 'Nunca usada na troca'}
        </span>
      </span>
    </li>
  );

  return (
    <div className={handles.linkedPage}>
      <header className={handles.linkedHead}>
        <h1 className={handles.linkedTitle}>Contas vinculadas</h1>
        <p className={handles.linkedLead}>
          Contas do fórum que a mesma pessoa juntou na troca de contas. Visível
          só para administradores. A conta principal é a primeira cadastrada no
          grupo.
        </p>
      </header>

      {groups.length === 0 ? (
        <p className={handles.linkedEmpty}>Nenhuma conta vinculada ainda.</p>
      ) : (
        <>
          <div className={handles.linkedSearch}>
            <label className={handles.linkedSrOnly} htmlFor={searchId}>
              Buscar por nome de conta
            </label>
            <SearchIcon className={handles.linkedSearchIcon} />
            <input
              id={searchId}
              type="search"
              className={handles.linkedSearchInput}
              placeholder="Buscar por nome de conta"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <p className={handles.linkedCount} aria-live="polite">
            {plural(shown.length, 'grupo', 'grupos')} ·{' '}
            {plural(accounts, 'conta', 'contas')}
          </p>
          {shown.length === 0 ? (
            <p className={handles.linkedEmpty}>
              Nenhuma conta com esse nome está vinculada a outra.
            </p>
          ) : (
            <ul className={handles.linkedGroups}>
              {shown.map((group) => (
                <li
                  key={group.accounts[0].forumUserId}
                  className={handles.linkedGroup}
                >
                  <ul className={handles.linkedList}>
                    {group.accounts.map(renderAccount)}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};

export default LinkedAccounts;
