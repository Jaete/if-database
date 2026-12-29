'use client';

import { useCallback, useEffect, useState } from 'react';
import type { IPlayerSummonView } from '@/db/playerSummons/playerSummon';
import type { TUse } from '@/db/summons/summon';

export interface ILinkChanges {
  summonId?: string;
  name?: string;
  formId?: string;
  category?: TUse;
  caretaker?: string;
  training?: string;
  raising?: string;
  notes?: string;
}

export class RequestError extends Error {
  constructor(
    message: string,
    public status?: number
  ) {
    super(message);
    this.name = 'RequestError';
  }
}

/** Throws with what the server said. */
export async function requestJson<T>(
  url: string,
  fallback: string,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(url, init).catch(() => null);
  const body = await res?.json().catch(() => null);
  if (!res?.ok || !body) {
    throw new RequestError(body?.error || fallback, res?.status);
  }
  return body as T;
}

const send = (method: string, data?: ILinkChanges): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  ...(data ? { body: JSON.stringify(data) } : {}),
});

/**
 * The links of one sheet. The component is keyed by sheet, so an answer that
 * arrives after the drawer moved to another player lands nowhere.
 */
export const usePlayerSummons = (slug: string, viewer?: string) => {
  const base = `/api/players/${encodeURIComponent(slug)}/summons`;
  const [links, setLinks] = useState<IPlayerSummonView[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading'
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    requestJson<IPlayerSummonView[]>(
      base,
      'Não foi possível carregar os vínculos.',
      { signal: abort.signal }
    ).then(
      (data) => {
        if (abort.signal.aborted) return;
        setLinks(data);
        setStatus('ready');
      },
      () => {
        if (!abort.signal.aborted) setStatus('error');
      }
    );
    return () => abort.abort();
    // `viewer`: staff and readers get different lists.
  }, [base, viewer, attempt]);

  const retry = useCallback(() => {
    setStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  /** Fetches again, keeping the current list on screen meanwhile. */
  const reload = () => setAttempt((n) => n + 1);

  const link = async (data: ILinkChanges) => {
    const created = await requestJson<IPlayerSummonView>(
      base,
      'Não foi possível vincular.',
      send('POST', data)
    );
    setLinks((prev) => [...prev, created]);
  };

  /** Replaces the same item: the creature stays the same one. */
  const change = async (id: string, data: ILinkChanges) => {
    const updated = await requestJson<IPlayerSummonView>(
      `${base}/${id}`,
      'Não foi possível salvar o vínculo.',
      send('PATCH', data)
    );
    setLinks((prev) => prev.map((l) => (l._id === id ? updated : l)));
  };

  const unlink = async (id: string) => {
    await requestJson(
      `${base}/${id}`,
      'Não foi possível desvincular.',
      send('DELETE')
    );
    setLinks((prev) => prev.filter((l) => l._id !== id));
  };

  return { links, status, retry, reload, link, change, unlink };
};
