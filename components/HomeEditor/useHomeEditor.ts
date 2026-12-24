'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAuth } from '@/app/context/AuthContext';
import type { IHomeContent } from '@/db/home/home';
import type { IHomeError } from '@/lib/homeValidate';
import type { IHomeState } from '@/services/homeContent.service';
import { portalCall, type PortalApi } from '../PortalEditor/api';

export type HomeAccess = 'ok' | 'anonymous' | 'denied';
export type HomeStatus =
  'published' | 'draft' | 'unsaved' | 'invalid' | 'conflict';
export type HomeBusy = 'save' | 'publish' | 'discard' | null;
export type HomeDialog =
  'publish' | 'discard' | 'reload' | 'overwrite' | 'positions' | null;

// Both sides come through the same parser, so the key order matches.
const same = (a: IHomeContent, b: IHomeContent) =>
  JSON.stringify(a) === JSON.stringify(b);

const failureMessage = ({ status, data }: PortalApi) => {
  if (status === 0) return 'Sem conexão. Nada foi perdido: tente de novo.';
  if (status === 401) return 'Sua sessão expirou. Entre de novo em outra aba.';
  if (status === 403) return 'Você não tem mais acesso a este editor.';
  return typeof data?.error === 'string'
    ? data.error
    : 'Algo deu errado. Tente de novo.';
};

interface IArgs {
  initialState: IHomeState | null;
  access: HomeAccess;
}

export const useHomeEditor = ({ initialState, access }: IArgs) => {
  const { user } = useAuth();
  const [server, setServer] = useState(initialState);
  const [form, setForm] = useState(initialState?.draft ?? null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [refused, setRefused] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState<HomeBusy>(null);
  const [conflict, setConflict] = useState<IHomeState | null>(null);
  const [errors, setErrors] = useState<IHomeError[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [dialog, setDialog] = useState<HomeDialog>(null);

  // Login, logout and account switches happen on the client: the signed-in
  // user wins over the `access` the page was rendered with.
  const allowed = !refused && (user ? !!user.canEditPortal : access === 'ok');
  const missing = allowed && !server;

  useEffect(() => {
    if (!missing) return;
    let cancelled = false;
    void portalCall('GET', '/api/home').then((response) => {
      if (cancelled) return;
      if (response.status === 200) {
        const home = response.data?.home as IHomeState;
        setServer(home);
        setForm(home.draft);
      } else if (response.status === 401 || response.status === 403) {
        setRefused(true);
      } else {
        setLoadFailed(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [missing, attempt]);

  const dirty = !!server && !!form && !same(form, server.draft);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const update = useCallback(
    (change: (current: IHomeContent) => IHomeContent) => {
      setForm((current) => (current ? change(current) : current));
      setErrors([]);
      setFailure(null);
    },
    []
  );

  // Common answer handling; returns the new state only on success.
  const settle = (response: PortalApi): IHomeState | null => {
    if (response.status === 200) {
      const home = response.data?.home as IHomeState;
      setServer(home);
      setConflict(null);
      return home;
    }
    if (response.status === 409) {
      setConflict(response.data?.current as IHomeState);
    } else if (response.status === 400 && response.data?.errors) {
      setErrors(response.data.errors as IHomeError[]);
    } else {
      setFailure(failureMessage(response));
    }
    return null;
  };

  const adopt = (home: IHomeState, sent: IHomeContent) =>
    // Anything edited while the request was in flight is kept.
    setForm((current) =>
      current && same(current, sent) ? home.draft : current
    );

  const put = async (content: IHomeContent, rev: number) => {
    const home = settle(
      await portalCall('PUT', '/api/home/draft', { content, rev })
    );
    if (home) adopt(home, content);
    return home;
  };

  const run = async (kind: HomeBusy, action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(kind);
    setErrors([]);
    setFailure(null);
    try {
      await action();
    } finally {
      setBusy(null);
    }
  };

  const save = () =>
    run('save', async () => {
      if (server && form) await put(form, server.rev);
    });

  const publish = () =>
    run('publish', async () => {
      if (!server || !form) return;
      // Unsaved changes go along: save them, then publish that revision.
      const saved = dirty ? await put(form, server.rev) : server;
      if (!saved) return;
      settle(await portalCall('POST', '/api/home/publish', { rev: saved.rev }));
    });

  const discard = () =>
    run('discard', async () => {
      if (!server) return;
      const home = settle(
        await portalCall('POST', '/api/home/discard', { rev: server.rev })
      );
      if (home) setForm(home.draft);
    });

  const reload = () => {
    if (!conflict) return;
    setServer(conflict);
    setForm(conflict.draft);
    setConflict(null);
    setErrors([]);
  };

  const overwrite = () =>
    run('save', async () => {
      if (conflict && form) await put(form, conflict.rev);
    });

  const retry = () => {
    setLoadFailed(false);
    setAttempt((value) => value + 1);
  };

  const differsFromPublished =
    !!server && !!form && !same(form, server.published);
  const status: HomeStatus = conflict
    ? 'conflict'
    : errors.length
      ? 'invalid'
      : dirty
        ? 'unsaved'
        : differsFromPublished
          ? 'draft'
          : 'published';
  const idle = !busy && !conflict;

  return {
    user,
    allowed,
    server,
    form,
    loadFailed,
    retry,
    update,
    status,
    busy,
    errors,
    failure,
    conflict,
    dialog,
    setDialog,
    canSave: idle && dirty,
    canPublish: idle && differsFromPublished,
    canDiscard:
      idle &&
      !!server &&
      !!form &&
      (dirty || !same(server.draft, server.published)),
    save,
    publish,
    discard,
    reload,
    overwrite,
  };
};

export type HomeEditorApi = ReturnType<typeof useHomeEditor>;
