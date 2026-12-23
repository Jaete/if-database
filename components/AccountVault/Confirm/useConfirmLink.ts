'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  endForumProof,
  forumProofUrl,
  startForumProof,
  vaultFetch,
  vaultMessage,
} from '@/lib/vaultScreen';

interface IPreview {
  typedName: string;
  provenName: string;
  matches: boolean;
  alreadyHere: boolean;
  inOtherGroup: boolean;
}

type TView =
  | { state: 'loading' }
  | { state: 'error'; code: string }
  | { state: 'preview'; preview: IPreview }
  | { state: 'done'; name: string; updated: boolean }
  | { state: 'cancelled' };

const PATH = '/contas/confirmar';

const read = () => vaultFetch<IPreview>('/api/accounts/confirm');

const write = (takeOver: boolean) =>
  vaultFetch(
    '/api/accounts/confirm',
    'POST',
    takeOver ? { takeOver: 'yes' } : {}
  );

const done = (preview: IPreview): TView => ({
  state: 'done',
  name: preview.provenName,
  updated: preview.alreadyHere,
});

export const useConfirmLink = (forumOrigin: string) => {
  const [view, setView] = useState<TView>({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const res = await read();
      // Checked before writing: a discarded run must not link twice.
      if (!alive) return;
      if (res.error === 'sem_prova' && startForumProof(forumOrigin, PATH)) {
        return;
      }
      if (!res.ok || !res.data) {
        setView({ state: 'error', code: res.error });
        return;
      }
      endForumProof(PATH);
      const preview = res.data;
      // The typed name was proven: nothing left to ask. Leaving another group
      // deletes a saved password, so that one still takes a click.
      if (!preview.matches || preview.inOtherGroup) {
        setView({ state: 'preview', preview });
        return;
      }
      const written = await write(false);
      if (!alive) return;
      setView(
        written.ok ? done(preview) : { state: 'error', code: written.error }
      );
    })();
    return () => {
      alive = false;
    };
  }, [forumOrigin, round]);

  const retry = useCallback(() => {
    setView({ state: 'loading' });
    setRound((n) => n + 1);
  }, []);

  const link = async (takeOver: boolean) => {
    if (view.state !== 'preview') return;
    setBusy(true);
    setError('');
    const res = await write(takeOver);
    setBusy(false);
    if (res.ok) setView(done(view.preview));
    else setError(vaultMessage(res.error));
  };

  const cancel = async () => {
    setBusy(true);
    const res = await vaultFetch('/api/accounts/pending', 'DELETE');
    setBusy(false);
    if (res.ok) setView({ state: 'cancelled' });
    else setError(vaultMessage(res.error));
  };

  const prove = () => {
    window.location.assign(forumProofUrl(forumOrigin, PATH));
  };

  return { view, busy, error, link, cancel, prove, retry };
};
