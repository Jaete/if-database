'use client';

import { useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import { holdNavigation } from '@/lib/navigationGuard';
import {
  vaultFetch,
  vaultMessage,
  type IScreenAccount,
} from '@/lib/vaultScreen';

type TAccount = IScreenAccount & { unverified: boolean };

export type TAccountsView =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  /** `message` says what is missing in /contas. */
  | { state: 'setup'; message: string }
  | { state: 'ready'; current: number; accounts: TAccount[] };

interface IAnswer {
  state: 'unproven' | 'none' | 'unauthorised' | 'ready';
  email?: string | null;
  current?: number;
  accounts?: TAccount[];
}

async function readView(): Promise<TAccountsView> {
  const res = await vaultFetch<IAnswer>('/api/accounts');
  const data = res.data;
  if (!data) return { state: 'error', message: vaultMessage(res.error) };
  if (data.state === 'ready') {
    if (!data.email) {
      return { state: 'setup', message: vaultMessage('email_pendente') };
    }
    return {
      state: 'ready',
      current: data.current!,
      accounts: data.accounts ?? [],
    };
  }
  const message =
    data.state === 'unauthorised'
      ? vaultMessage('dispositivo_nao_autorizado')
      : data.state === 'none'
        ? 'Você ainda não salvou contas.'
        : vaultMessage('sem_prova');
  return { state: 'setup', message };
}

export const useAccounts = () => {
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<TAccountsView>({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { settleSession } = useAuth();

  // Read again on each opening: the list changes in /contas.
  const toggle = () => {
    setOpen(!open);
    if (open) return;
    setError('');
    void readView().then(setView);
  };

  const run = async (target: number) => {
    setBusy(true);
    setError('');
    // The switch rewrites the session cookie: wait for a verify in flight,
    // which could otherwise renew the previous account's cookie afterwards.
    await settleSession();
    const res = await vaultFetch('/api/accounts/switch', 'POST', {
      target: String(target),
    });
    if (res.ok) {
      // Server pages were rendered for the previous account.
      window.location.reload();
      return;
    }
    setBusy(false);
    setError(vaultMessage(res.error));
  };

  const switchTo = (target: number) => {
    if (!holdNavigation(() => void run(target))) void run(target);
  };

  return { open, toggle, view, busy, error, switchTo };
};
