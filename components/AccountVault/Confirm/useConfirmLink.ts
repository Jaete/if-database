'use client';

import { useCallback, useEffect, useState } from 'react';
import { forumProofUrl, vaultFetch, vaultMessage } from '@/lib/vaultScreen';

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
  | { state: 'done'; name: string }
  | { state: 'cancelled' };

const read = () => vaultFetch<IPreview>('/api/accounts/confirm');

const toView = (res: Awaited<ReturnType<typeof read>>): TView =>
  res.ok && res.data
    ? { state: 'preview', preview: res.data }
    : { state: 'error', code: res.error };

export const useConfirmLink = (forumOrigin: string) => {
  const [view, setView] = useState<TView>({ state: 'loading' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    void read().then((res) => {
      if (alive) setView(toView(res));
    });
    return () => {
      alive = false;
    };
  }, []);

  const retry = useCallback(async () => {
    setView({ state: 'loading' });
    setView(toView(await read()));
  }, []);

  const link = async (takeOver: boolean) => {
    if (view.state !== 'preview') return;
    setBusy(true);
    setError('');
    const res = await vaultFetch(
      '/api/accounts/confirm',
      'POST',
      takeOver ? { takeOver: 'yes' } : {}
    );
    setBusy(false);
    if (res.ok) setView({ state: 'done', name: view.preview.provenName });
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
    window.location.assign(forumProofUrl(forumOrigin, '/contas/confirmar'));
  };

  return { view, busy, error, link, cancel, prove, retry };
};
