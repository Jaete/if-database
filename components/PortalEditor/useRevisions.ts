'use client';

import { useEffect, useState } from 'react';
import type { IPortalRevisionMeta } from '@/services/portal.service';
import { portalCall } from './api';

export type RemoteStatus = 'loading' | 'ready' | 'error';

interface IState {
  status: RemoteStatus;
  items: IPortalRevisionMeta[];
}

/**
 * The last publications and restores (metadata only). `refreshKey` refetches
 * quietly: the list in view stays until the new one arrives.
 */
export const useRevisions = (enabled: boolean, refreshKey: number) => {
  const [state, setState] = useState<IState>({ status: 'loading', items: [] });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    portalCall('GET', '/api/portal/revisions').then((api) => {
      if (cancelled) return;
      if (api.status === 200 && Array.isArray(api.data?.revisions)) {
        setState({
          status: 'ready',
          items: api.data.revisions as IPortalRevisionMeta[],
        });
      } else {
        setState((prev) =>
          prev.status === 'ready' ? prev : { status: 'error', items: [] }
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, refreshKey, attempt]);

  const retry = () => {
    setState({ status: 'loading', items: [] });
    setAttempt((value) => value + 1);
  };

  return { status: state.status, items: state.items, retry };
};

export type PortalHistoryApi = ReturnType<typeof useRevisions>;
