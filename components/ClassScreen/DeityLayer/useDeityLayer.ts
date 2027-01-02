'use client';

import { useEffect, useState } from 'react';
import type IDeificOrder from '@/db/deificOrders/deificOrder';
import type IDeity from '@/db/deities/deity';
import type { IPantheonGroup } from '../../PantheonIndex';

interface IDeityData {
  deity: IDeity;
  order?: IDeificOrder;
  registered: string[];
}

export type TLayerData =
  | { slug: ''; groups: IPantheonGroup[] }
  | ({ slug: string } & IDeityData);

// What was already opened shows at once, and is reloaded underneath.
const seen = new Map<string, TLayerData>();

/** Loads the Pantheon index (`slug` empty) or one deity, on demand. */
export function useDeityLayer(slug: string) {
  const [loaded, setLoaded] = useState<TLayerData>();
  const [failed, setFailed] = useState<string>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    const url = slug ? `/api/deities/${slug}` : '/api/deities';
    fetch(url, { signal: request.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`http ${res.status}`);
        return res.json();
      })
      .then((data) => {
        const next: TLayerData = slug
          ? { ...data, slug }
          : { slug, groups: data };
        seen.set(slug, next);
        setLoaded(next);
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(slug);
      });
    return () => request.abort();
  }, [slug, attempt]);

  return {
    data: loaded?.slug === slug ? loaded : seen.get(slug),
    failed: failed === slug,
    retry: () => {
      setFailed(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
