'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  endForumProof,
  forumProofUrl,
  startForumProof,
  vaultFetch,
  vaultMessage,
  type ICodeSent,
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
      /** Masked; null while the group has not confirmed one. */
      email: string | null;
    };

export type TVaultConfirm =
  | { action: 'remove'; account: IScreenAccount }
  | { action: 'deleteAll' }
  | { action: 'restart'; name: string }
  | { action: 'disconnect' };

export type TVaultEditing = { id: number; mode: 'update' | 'unlock' } | null;

/** A code waiting to be typed, and what it confirms. */
export type TVaultStep =
  (ICodeSent & { kind: 'signup' | 'email' | 'authorise' }) | null;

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
  const [step, setStep] = useState<TVaultStep>(null);
  const [changingEmail, setChangingEmail] = useState(false);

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
      if (res.ok && res.data) {
        if (res.data.state !== 'unproven') endForumProof('/contas');
        // Not proven yet: go and prove it, leaving the spinner up.
        else if (startForumProof(forumOrigin, '/contas')) return;
      }
      setView(
        res.ok && res.data
          ? res.data
          : { state: 'error', message: vaultMessage(res.error) }
      );
    });
    // Back from the forum may restore this page mid redirect.
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onShow);
    return () => {
      alive = false;
      window.removeEventListener('pageshow', onShow);
    };
  }, [forumOrigin]);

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
      setStep(null);
      setChangingEmail(false);
      setNote({ tone: 'success', text: success });
    } else {
      if (res.error === 'codigo_expirado') setStep(null);
      setNote({ tone: 'error', text: vaultMessage(res.error) });
    }
    await load();
  };

  /** A request that may answer with a code to type; null when it did not. */
  const ask = async (url: string, body: Record<string, string>) => {
    setBusy(true);
    setNote(null);
    const res = await vaultFetch<Partial<ICodeSent>>(url, 'POST', body);
    setBusy(false);
    if (!res.ok) {
      setNote({ tone: 'error', text: vaultMessage(res.error) });
      return null;
    }
    return res.data;
  };

  const requestEmail = async (email: string) => {
    const sent = await ask('/api/accounts/email', { email });
    if (!sent?.challenge) return;
    setStep({
      ...(sent as ICodeSent),
      kind: view.state === 'none' ? 'signup' : 'email',
    });
  };

  const confirmEmail = (code: string, currentCode?: string) =>
    step &&
    run(
      '/api/accounts/email/confirm',
      'POST',
      {
        challenge: step.challenge,
        code,
        ...(currentCode === undefined ? {} : { currentCode }),
      },
      'E-mail confirmado.'
    );

  const createGroup = (password: string, code: string) =>
    step &&
    run(
      '/api/accounts',
      'POST',
      { password, code, challenge: step.challenge },
      'Conta salva.'
    );

  const authorise = async (password: string) => {
    const sent = await ask('/api/accounts/authorise', { password });
    if (!sent) return;
    if (sent.challenge) {
      setStep({ ...(sent as ICodeSent), kind: 'authorise' });
    } else {
      setNote({ tone: 'success', text: 'Navegador autorizado.' });
      await load();
    }
  };

  const confirmAuthorise = (code: string) =>
    step &&
    run(
      '/api/accounts/authorise',
      'POST',
      { challenge: step.challenge, code },
      'Navegador autorizado.'
    );

  const startEmailChange = () => {
    setNote(null);
    setChangingEmail(true);
  };

  const cancelStep = () => {
    setStep(null);
    setChangingEmail(false);
    setNote(null);
  };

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
    step,
    changingEmail,
    startEmailChange,
    cancelStep,
    requestEmail,
    confirmEmail,
    createGroup,
    authorise,
    confirmAuthorise,
    updatePassword,
    unlock,
    addAccount,
    cancelPending,
    prove,
    retry,
  };
};
