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
      .then((data) =>
        setLoaded(slug ? { ...data, slug } : { slug, groups: data })
      )
      .catch(() => {
        if (!request.signal.aborted) setFailed(slug);
      });
    return () => request.abort();
  }, [slug, attempt]);

  return {
    data: loaded?.slug === slug ? loaded : undefined,
    failed: failed === slug,
    retry: () => {
      setFailed(undefined);
      setAttempt((n) => n + 1);
    },
  };
}
