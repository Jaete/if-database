'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  EMBED_MSG_SOURCE,
  isHostMessage,
  parseHelloUserId,
} from '@/hooks/useEmbedIdentity';
import { postToHost } from '@/lib/embedHost';
import {
  vaultFetch,
  vaultMessage,
  type ICodeSent,
  type IScreenAccount,
} from '@/lib/vaultScreen';

const HELLO_WAIT_MS = 2000;
const KNOCK_MS = 400;
const VERIFY_WAIT_MS = 15_000;

interface IAnswer {
  state: 'none' | 'email' | 'unauthorised' | 'ready';
  current: number;
  accounts: IScreenAccount[];
}

export type TSwitcherView =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'loggedOut' }
  | { state: 'none' }
  | { state: 'email' }
  | { state: 'unauthorised' }
  | { state: 'disconnected' }
  | { state: 'ready'; current: number | null; accounts: IScreenAccount[] };

/**
 * The logged forum account (null when logged out, undefined when no forum page
 * answers) plus how to ask it for a nonce verification. Unlike
 * `useEmbedIdentity`, it never ends the embed session: "Voltar para A" on the
 * login page depends on it surviving a logout.
 */
function connectForum(forumOrigin: string) {
  const parent = window.parent;
  const listeners = new Set<(data: Record<string, unknown>) => void>();
  const onMessage = (event: MessageEvent) => {
    if (!isHostMessage(event, forumOrigin, parent)) return;
    listeners.forEach((listener) => listener(event.data));
  };
  window.addEventListener('message', onMessage);

  const waitFor = <T>(
    type: string,
    ms: number,
    pick: (data: Record<string, unknown>) => T
  ) =>
    new Promise<T | undefined>((resolve) => {
      const listener = (data: Record<string, unknown>) => {
        if (data.type !== type) return;
        window.clearTimeout(timer);
        listeners.delete(listener);
        resolve(pick(data));
      };
      const timer = window.setTimeout(() => {
        listeners.delete(listener);
        resolve(undefined);
      }, ms);
      listeners.add(listener);
    });

  const hello = async (): Promise<number | null | undefined> => {
    if (parent === window || !forumOrigin) return undefined;
    const answer = waitFor('host:hello', HELLO_WAIT_MS, parseHelloUserId);
    const knock = () =>
      parent.postMessage(
        { source: EMBED_MSG_SOURCE, type: 'embed:ready' },
        forumOrigin
      );
    knock();
    const again = window.setInterval(knock, KNOCK_MS);
    const user = await answer;
    window.clearInterval(again);
    return user;
  };

  /** Opens an embed session for the logged account (sso.js writes a nonce). */
  const verify = async (): Promise<boolean> => {
    const requestId = crypto.randomUUID();
    const answer = waitFor('host:verify-result', VERIFY_WAIT_MS, (data) =>
      data.requestId === requestId && data.ok ? data.ticket : null
    );
    parent.postMessage(
      { source: EMBED_MSG_SOURCE, type: 'embed:verify-request', requestId },
      forumOrigin
    );
    const ticket = await answer;
    if (typeof ticket !== 'string') return false;
    const res = await fetch('/api/auth/forum/embed-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
    }).catch(() => null);
    return !!res?.ok;
  };

  return {
    hello,
    verify,
    close: () => window.removeEventListener('message', onMessage),
  };
}

async function hasSessionOf(forumUserId: number) {
  const res = await vaultFetch<{ forumUserId: number }>(
    `/api/auth/forum/embed-session?expect=${forumUserId}`
  );
  return res.ok && Number(res.data?.forumUserId) === forumUserId;
}

async function readView(
  forum: ReturnType<typeof connectForum>
): Promise<TSwitcherView> {
  const user = await forum.hello();
  const url = user
    ? `/api/embed/accounts?expect=${user}`
    : '/api/embed/accounts';
  let res = await vaultFetch<IAnswer>(url);

  // No session, or one of an account outside the group: identify the logged
  // account. "none"/"unauthorised" may also describe a stale session.
  const stale =
    !!user &&
    (res.error === 'sem_sessao' ||
      res.error === 'outra_conta' ||
      (res.ok && res.data?.state !== 'ready' && !(await hasSessionOf(user))));
  if (stale) {
    if (!(await forum.verify())) {
      return {
        state: 'error',
        message: 'Não foi possível identificar sua conta no fórum.',
      };
    }
    res = await vaultFetch<IAnswer>(url);
  }

  if (!res.ok || !res.data) {
    if (res.error === 'sem_sessao') return { state: 'loggedOut' };
    return { state: 'error', message: vaultMessage(res.error) };
  }
  if (res.data.state !== 'ready') return { state: res.data.state };
  return {
    state: 'ready',
    // Logged out: the session's account is not "the current one".
    current: user === null ? null : res.data.current,
    accounts: res.data.accounts,
  };
}

export const useAccountSwitcher = (forumOrigin: string) => {
  const [view, setView] = useState<TSwitcherView>({ state: 'loading' });
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Code sent to authorise this browser. */
  const [codeSent, setCodeSent] = useState<ICodeSent | null>(null);
  /** Locked account whose password is being asked. */
  const [unlocking, setUnlocking] = useState<IScreenAccount | null>(null);

  useEffect(() => {
    let alive = true;
    const forum = connectForum(forumOrigin);
    void readView(forum).then((next) => {
      if (alive) setView(next);
    });
    return () => {
      alive = false;
      forum.close();
    };
  }, [forumOrigin, round]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        postToHost(forumOrigin, { type: 'embed:close-contas' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [forumOrigin]);

  const reload = useCallback(() => {
    setView({ state: 'loading' });
    setError('');
    setUnlocking(null);
    setCodeSent(null);
    setRound((n) => n + 1);
  }, []);

  const authorise = async (password: string) => {
    setBusy(true);
    setError('');
    const res = await vaultFetch<Partial<ICodeSent>>(
      '/api/embed/accounts',
      'POST',
      { password }
    );
    setBusy(false);
    if (!res.ok) setError(vaultMessage(res.error));
    else if (res.data?.challenge) setCodeSent(res.data as ICodeSent);
    else reload();
  };

  const confirmCode = async (code: string) => {
    if (!codeSent) return;
    setBusy(true);
    setError('');
    const res = await vaultFetch('/api/embed/accounts', 'POST', {
      challenge: codeSent.challenge,
      code,
    });
    setBusy(false);
    if (res.ok) {
      reload();
      return;
    }
    if (res.error === 'codigo_expirado') setCodeSent(null);
    setError(vaultMessage(res.error));
  };

  const cancelCode = () => {
    setCodeSent(null);
    setError('');
  };

  const disconnect = async () => {
    setBusy(true);
    setError('');
    const res = await vaultFetch('/api/embed/accounts', 'DELETE');
    setBusy(false);
    if (res.ok) setView({ state: 'disconnected' });
    else setError(vaultMessage(res.error));
  };

  /** A locked account is asked for its password first, then switched to. */
  const switchTo = async (target: IScreenAccount, password?: string) => {
    if (view.state !== 'ready') return;
    if (target.locked && password === undefined) {
      setError('');
      setUnlocking(target);
      return;
    }
    setBusy(true);
    setError('');
    const res = await vaultFetch<{
      url: string;
      para: { forumUserId: number; username: string };
    }>('/api/embed/accounts/switch', 'POST', {
      target: String(target.forumUserId),
      ...(password === undefined ? {} : { password }),
    });
    if (!res.ok || !res.data) {
      setBusy(false);
      if (res.error === 'dispositivo_nao_autorizado') {
        setView({ state: 'unauthorised' });
      } else if (res.error === 'email_pendente') {
        setView({ state: 'email' });
      } else if (res.error === 'conta_bloqueada') {
        setUnlocking(target);
      } else {
        setError(vaultMessage(res.error));
      }
      return;
    }
    // Still locked in the list: the server unlocks only when the switch page
    // redeems the token, which a cancelled switch never does.
    setUnlocking(null);
    if (window.parent === window) {
      window.location.assign(res.data.url);
      return;
    }
    const from = view.accounts.find((a) => a.forumUserId === view.current);
    postToHost(forumOrigin, {
      type: 'embed:switch-account',
      url: res.data.url,
      de: from
        ? { forumUserId: from.forumUserId, username: from.username }
        : null,
      para: res.data.para,
    });
    // The host may keep the page (unsent text): the list stays usable.
    setBusy(false);
  };

  return {
    view,
    busy,
    error,
    unlocking,
    cancelUnlock: () => setUnlocking(null),
    authorise,
    codeSent,
    confirmCode,
    cancelCode,
    switchTo,
    disconnect,
    reload,
  };
};
