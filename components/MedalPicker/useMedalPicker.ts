'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { IMedalGrantResult, IMedalPickerData } from '@/lib/medal';
import { MedalRequestError, medalRequest } from '@/lib/medalClient';
import { parseUndoMessage, postMedalMessage } from '@/lib/medalMessages';
import { useEmbedIdentity } from '@/hooks/useEmbedIdentity';

export type TPickerPhase =
  | 'loading'
  | 'ready'
  | 'anonymous'
  | 'denied'
  | 'error';

// The forum waits 15s for the answer to 'undo'.
const UNDO_TIMEOUT_MS = 12_000;

const noSubscription = () => () => {};

export function useMedalPicker(forumUserId: number, forumOrigin: string) {
  const { state, refresh } = useEmbedIdentity({ forumOrigin });
  const url = `/api/embed/medals/${forumUserId}`;
  // The server cannot know if there is a host page: it renders 'loading', and
  // so must the hydration pass.
  const hydrated = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false
  );
  const [data, setData] = useState<IMedalPickerData | null>(null);
  const [loadError, setLoadError] = useState<'denied' | 'error' | null>(null);
  const [filter, setFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);
  // Title of a medal deleted while the box was open.
  const [removed, setRemoved] = useState<string | null>(null);
  // Grants made by this opening, medal id to grant id: the only undoable ones.
  const granted = useRef(new Map<string, string>());

  const load = useCallback(() => {
    medalRequest<IMedalPickerData>(url)
      .then((next) => {
        setLoadError(null);
        setData(next);
      })
      .catch((error: unknown) => {
        const status = error instanceof MedalRequestError ? error.status : 0;
        setLoadError(status === 403 ? 'denied' : 'error');
      });
  }, [url]);

  useEffect(() => {
    if (state === 'identified') load();
  }, [state, load]);

  const setOwned = useCallback((medalId: string, has: boolean) => {
    setData((current) =>
      current
        ? {
            ...current,
            owned: has
              ? [...new Set([...current.owned, medalId])]
              : current.owned.filter((id) => id !== medalId),
          }
        : current
    );
  }, []);

  useEffect(() => {
    const onMessage = async (event: MessageEvent) => {
      const medalId = parseUndoMessage(event, forumOrigin, window.parent);
      if (!medalId) return;
      const failed = () =>
        postMedalMessage(forumOrigin, { event: 'undo-failed', medalId });
      const grantId = granted.current.get(medalId);
      if (!grantId) return failed();
      // Taken out first: a repeated message must not run twice.
      granted.current.delete(medalId);
      try {
        const { medals } = await medalRequest<
          Pick<IMedalGrantResult, 'medals'>
        >(
          url,
          'DELETE',
          { medalId, grantId },
          AbortSignal.timeout(UNDO_TIMEOUT_MS)
        );
        setOwned(medalId, false);
        postMedalMessage(forumOrigin, {
          event: 'changed',
          forumUserId,
          medals,
        });
      } catch {
        granted.current.set(medalId, grantId);
        failed();
      }
    };
    window.addEventListener('message', onMessage);
    postMedalMessage(forumOrigin, { event: 'ready' });
    return () => window.removeEventListener('message', onMessage);
  }, [forumOrigin, forumUserId, url, setOwned]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      postMedalMessage(forumOrigin, { event: 'close' });
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [forumOrigin]);

  const grant = async (medalId: string) => {
    if (busyId) return;
    setBusyId(medalId);
    setFailedId(null);
    setRemoved(null);
    try {
      const result = await medalRequest<IMedalGrantResult>(url, 'POST', {
        medalId,
      });
      if (result.created) granted.current.set(medalId, result.grantId);
      setOwned(medalId, true);
      postMedalMessage(forumOrigin, {
        event: 'changed',
        forumUserId,
        medals: result.medals,
        // Somebody else had granted it: nothing of ours to announce or undo.
        ...(result.created ? { granted: result.medal } : {}),
      });
    } catch (error) {
      if (error instanceof MedalRequestError && error.status === 404) {
        // Trying again cannot work: show the list as it is now.
        setRemoved(data?.medals.find((m) => m.id === medalId)?.title ?? '');
        load();
      } else setFailedId(medalId);
    } finally {
      setBusyId(null);
    }
  };

  let phase: TPickerPhase = 'loading';
  if (!hydrated) phase = 'loading';
  else if (state === 'none' || state === 'failed') phase = 'anonymous';
  else if (loadError) phase = loadError;
  else if (data) phase = 'ready';

  return {
    phase,
    data,
    filter,
    setFilter,
    busyId,
    failedId,
    removed,
    grant,
    close: () => postMedalMessage(forumOrigin, { event: 'close' }),
    retry: () => {
      if (phase === 'anonymous') return refresh();
      setLoadError(null);
      load();
    },
  };
}
