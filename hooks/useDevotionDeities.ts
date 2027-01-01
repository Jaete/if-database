'use client';

import { useEffect, useState } from 'react';
import type { IDevotionDeity } from '@/lib/pantheon/devotion';

// One request per page, shared by every place that shows "Adoração".
let request: Promise<IDevotionDeity[]> | null = null;

const load = () => {
  request ??= fetch('/api/embed/deities').then((res) => {
    if (!res.ok) throw new Error(String(res.status));
    return res.json() as Promise<IDevotionDeity[]>;
  });
  return request.catch((error) => {
    request = null;
    throw error;
  });
};

/** The Panteão as the sheets need it; fetched only when `enabled`. */
export const useDevotionDeities = (enabled: boolean) => {
  const [deities, setDeities] = useState<IDevotionDeity[]>([]);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    load().then(
      (next) => {
        if (!alive) return;
        setDeities(next);
        setLoaded(true);
        setFailed(false);
      },
      () => alive && setFailed(true)
    );
    return () => {
      alive = false;
    };
  }, [enabled]);

  return { deities, loaded, failed };
};
