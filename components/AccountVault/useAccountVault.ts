'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  forumProofUrl,
  vaultFetch,
  vaultMessage,
  type IScreenAccount,
} from '@/lib/vaultScreen';

type Pending = { username: string } | null;

export type TVaultState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'unproven' }
  | {
      state: 'none';
      current: number;
      currentName: string;
      pending: Pending;
    }
  | {
      state: 'unauthorised';
      current: number;
      currentName: string;
      pending: Pending;
    }
  | {
      state: 'ready';
      current: number;
      pending: Pending;
      accounts: IScreenAccount[];
    };

export type TVaultConfirm =
  | { action: 'remove'; account: IScreenAccount }
  | { action: 'deleteAll' }
  | { action: 'restart'; name: string }
  | { action: 'disconnect' };

export type TVaultEditing = { id: number; mode: 'update' | 'unlock' } | null;

export interface INote {
  tone: 'success' | 'error';
  text: string;
}

export const useAccountVault = (forumOrigin: string) => {
  const [view, setView] = useState<TVaultState>({ state: 'loading' });
  const [note, setNote] = useState<INote | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<TVaultEditing>(null);
  const [confirm, setConfirm] = useState<TVaultConfirm | null>(null);

  const load = useCallback(async () => {
    const res = await vaultFetch<TVaultState>('/api/accounts');
    setView(
      res.ok && res.data
        ? res.data
        : { state: 'error', message: vaultMessage(res.error) }
    );
  }, []);

  useEffect(() => {
    let alive = true;
    void vaultFetch<TVaultState>('/api/accounts').then((res) => {
      if (!alive) return;
      // Coming from the switcher's "Desconectar este navegador": ask first.
      const url = new URL(window.location.href);
      if (url.searchParams.has('desconectar')) {
        url.searchParams.delete('desconectar');
        window.history.replaceState(null, '', url);
        setConfirm({ action: 'disconnect' });
      }
      setView(
        res.ok && res.data
          ? res.data
          : { state: 'error', message: vaultMessage(res.error) }
      );
    });
    return () => {
      alive = false;
    };
  }, []);

  /** Runs one write, then reads everything again. */
  const run = async (
    url: string,
    method: string,
    body: Record<string, string> | undefined,
    success: string
  ) => {
    setBusy(true);
    setNote(null);
    const res = await vaultFetch(url, method, body);
    setBusy(false);
    if (res.ok) {
      setEditing(null);
      setNote({ tone: 'success', text: success });
    } else {
      setNote({ tone: 'error', text: vaultMessage(res.error) });
    }
    await load();
  };

  const createGroup = (password: string) =>
    run('/api/accounts', 'POST', { password }, 'Conta salva.');

  const authorise = (password: string) =>
    run(
      '/api/accounts/authorise',
      'POST',
      { password },
      'Navegador autorizado.'
    );

  const updatePassword = (forumUserId: number, password: string) =>
    run(
      `/api/accounts/${forumUserId}`,
      'PATCH',
      { password },
      'Senha atualizada.'
    );

  const unlock = (forumUserId: number, password: string) =>
    run(
      `/api/accounts/${forumUserId}/unlock`,
      'POST',
      { password },
      'Conta desbloqueada neste navegador.'
    );

  const cancelPending = () =>
    run('/api/accounts/pending', 'DELETE', undefined, 'Pedido cancelado.');

  // The forum page logs account B in and then proves it (see conta-switcher.js).
  const addAccount = async (username: string, password: string) => {
    setBusy(true);
    setNote(null);
    const res = await vaultFetch<{ forumUrl: string }>(
      '/api/accounts/pending',
      'POST',
      { username, password }
    );
    if (res.ok && res.data) {
      window.location.assign(res.data.forumUrl);
      return;
    }
    setBusy(false);
    setNote({ tone: 'error', text: vaultMessage(res.error) });
  };

  const runConfirm = () => {
    if (!confirm) return;
    if (confirm.action === 'remove') {
      void run(
        `/api/accounts/${confirm.account.forumUserId}`,
        'DELETE',
        undefined,
        `${confirm.account.username} saiu da lista.`
      );
    } else if (confirm.action === 'deleteAll') {
      void run(
        '/api/accounts',
        'DELETE',
        undefined,
        'Senhas e navegadores apagados.'
      );
    } else if (confirm.action === 'disconnect') {
      void run(
        '/api/accounts/device',
        'DELETE',
        undefined,
        'Este navegador foi desconectado.'
      );
    } else {
      void run(
        '/api/accounts/restart',
        'POST',
        {},
        'Esta conta saiu do grupo anterior.'
      );
    }
  };

  const prove = (path: string) => {
    window.location.assign(forumProofUrl(forumOrigin, path));
  };

  const retry = () => {
    setView({ state: 'loading' });
    void load();
  };

  return {
    view,
    note,
    dismissNote: () => setNote(null),
    busy,
    editing,
    setEditing,
    confirm,
    setConfirm,
    runConfirm,
    createGroup,
    authorise,
    updatePassword,
    unlock,
    addAccount,
    cancelPending,
    prove,
    retry,
  };
};
