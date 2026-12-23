'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  IAdventureView,
  ICandidate,
  ILedgerEntryView,
} from '@/services/adventure.service';
import type { IPlayerSearchResult } from '@/services/adventureWatchers.service';
import { addSequentially, bulkAddMessage } from '@/lib/adventureFormat';
import { jsonBody } from '@/lib/adventureApi';
import {
  isForumAdventureChange,
  notifyAdventureChanged,
} from '@/lib/embedHost';
import { EMBED_MSG_SOURCE, useEmbedIdentity } from '@/hooks/useEmbedIdentity';

type Phase = 'loading' | 'ready' | 'error';
type CandidatesState = 'idle' | 'loading' | 'ready' | 'error';

interface IReadResponse {
  adventure: IAdventureView | null;
  me: { forumUserId: number; username: string } | null;
  canCreate: boolean;
  canEdit: boolean;
}

interface IApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string;
}

const NETWORK_ERROR = 'Sem conexão. Verifique a internet e tente de novo.';

async function call<T>(
  url: string,
  init?: RequestInit
): Promise<IApiResult<T>> {
  try {
    const res = await fetch(url, {
      credentials: 'include',
      cache: 'no-store',
      ...init,
    });
    const data = (await res.json().catch(() => null)) as
      (T & { error?: string }) | null;
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? '' : (data?.error ?? 'Não foi possível concluir.'),
    };
  } catch {
    return { ok: false, status: 0, data: null, error: NETWORK_ERROR };
  }
}

const writeInit = (method: string, playerId: string): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ playerId }),
});

/**
 * Opens a sheet in the forum's modal when the panel runs inside the forum
 * (the forum validates and opens it). Returns false when there is no host, so
 * the caller lets the link open in a new tab.
 */
function openSheetInForum(id: string, forumOrigin?: string): boolean {
  if (!forumOrigin || window.parent === window) return false;
  window.parent.postMessage(
    { source: EMBED_MSG_SOURCE, type: 'embed:open-ficha', id },
    forumOrigin
  );
  return true;
}

export function useAdventurePanel({
  topicId,
  forumOrigin,
  initialAdventure,
}: {
  topicId: number;
  forumOrigin?: string;
  initialAdventure: IAdventureView | null;
}) {
  const { state: identityState, refresh } = useEmbedIdentity({ forumOrigin });
  const base = `/api/embed/adventures/${topicId}`;
  const notifyChanged = useCallback(
    () => notifyAdventureChanged(forumOrigin, topicId),
    [forumOrigin, topicId]
  );

  const [phase, setPhase] = useState<Phase>(
    initialAdventure ? 'ready' : 'loading'
  );
  const [adventure, setAdventure] = useState(initialAdventure);
  const [me, setMe] = useState<IReadResponse['me']>(null);
  const [canCreate, setCanCreate] = useState(false);
  const [canEdit, setCanEdit] = useState(false);

  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState('');

  const [editing, setEditing] = useState(false);
  const [candidates, setCandidates] = useState<ICandidate[]>([]);
  const [candidatesState, setCandidatesState] =
    useState<CandidatesState>('idle');
  const [query, setQuery] = useState('');
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{
    name: string;
    message: string;
  } | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const [bulkNotice, setBulkNotice] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState('');
  // The server refused a removal because open entries hold the character.
  const [heldRaw, setHeldRaw] = useState<{
    playerId: string;
    entryIds: string[];
  } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');

  // Only the latest read may write state (identity can change while one runs).
  const readSeq = useRef(0);

  const applyRead = useCallback((res: IApiResult<IReadResponse>) => {
    if (!res.ok || !res.data) {
      setPhase((current) => (current === 'ready' ? current : 'error'));
      return;
    }
    setAdventure(res.data.adventure);
    setMe(res.data.me);
    setCanCreate(res.data.canCreate);
    setCanEdit(res.data.canEdit);
    if (!res.data.canEdit) setEditing(false);
    setPhase('ready');
  }, []);

  const load = useCallback(async () => {
    const seq = ++readSeq.current;
    const res = await call<IReadResponse>(base);
    if (seq === readSeq.current) applyRead(res);
  }, [base, applyRead]);

  // Flags depend on who is reading, so read again once the handshake ends
  // (either way: identified, or answered "nobody").
  useEffect(() => {
    if (identityState === 'unknown' || identityState === 'failed') return;
    const seq = ++readSeq.current;
    void call<IReadResponse>(base).then((res) => {
      if (seq === readSeq.current) applyRead(res);
    });
  }, [identityState, base, applyRead]);

  const loadCandidates = useCallback(async () => {
    setCandidatesState('loading');
    const res = await call<{ candidates: ICandidate[] }>(`${base}/candidates`);
    if (!res.ok || !res.data) {
      setCandidatesState('error');
      return;
    }
    setCandidates(res.data.candidates);
    setCandidatesState('ready');
  }, [base]);

  // Live updates pushed by the forum page (its SSE stream, forwarded as a
  // message). Silent on purpose: no phase change, no skeleton, and the picker's
  // unsaved marks live in the picker itself, so a read only refreshes the
  // lists under them (a mark on a sheet that is no longer free just drops out).
  // Never calls notifyChanged: the forum would echo it back and loop.
  const editingRef = useRef(false);
  const candidatesReadyRef = useRef(false);
  useEffect(() => {
    editingRef.current = editing;
    candidatesReadyRef.current = candidatesState === 'ready';
  }, [editing, candidatesState]);

  const liveRunning = useRef(false);
  const liveAgain = useRef(false);
  const liveRead = useCallback(async () => {
    if (liveRunning.current) {
      liveAgain.current = true;
      return;
    }
    liveRunning.current = true;
    try {
      do {
        liveAgain.current = false;
        await load();
        if (editingRef.current && candidatesReadyRef.current) {
          const res = await call<{ candidates: ICandidate[] }>(
            `${base}/candidates`
          );
          if (res.ok && res.data) setCandidates(res.data.candidates);
        }
      } while (liveAgain.current);
    } finally {
      liveRunning.current = false;
    }
  }, [base, load]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        isForumAdventureChange(event, forumOrigin, window.parent, topicId) &&
        window.parent !== window
      ) {
        void liveRead();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [forumOrigin, topicId, liveRead]);

  const start = useCallback(async () => {
    setStarting(true);
    setStartError('');
    const res = await call<{ adventure: IAdventureView }>(base, {
      method: 'POST',
    });
    setStarting(false);
    if (!res.ok || !res.data) {
      setStartError(res.error);
      return;
    }
    setAdventure(res.data.adventure);
    setCanCreate(false);
    notifyChanged();
    void load();
  }, [base, load, notifyChanged]);

  const startEditing = useCallback(() => {
    setEditing(true);
    setNotice(null);
    setRowErrors({});
    setQuery('');
    void loadCandidates();
  }, [loadCandidates]);

  const stopEditing = useCallback(() => {
    setEditing(false);
    setConfirmId(null);
    setNotice(null);
    setBulkNotice(null);
  }, []);

  const mark = useCallback(
    (playerId: string, state: ICandidate['state']) =>
      setCandidates((list) =>
        list.map((c) => (c.player._id === playerId ? { ...c, state } : c))
      ),
    []
  );

  const add = useCallback(
    async (candidate: ICandidate) => {
      const { _id, name } = candidate.player;
      setPendingId(_id);
      setNotice(null);
      setRowErrors((errors) => {
        const rest = { ...errors };
        delete rest[_id];
        return rest;
      });
      const res = await call<{ adventure: IAdventureView }>(
        `${base}/participants`,
        writeInit('POST', _id)
      );
      setPendingId(null);
      if (res.ok && res.data) {
        setAdventure(res.data.adventure);
        mark(_id, 'inThis');
        notifyChanged();
        return;
      }
      if (res.status === 409) {
        // Someone else took the sheet (or the adventure ended): show the
        // fresh state and say why it did not go in.
        setNotice({ name, message: res.error });
        void loadCandidates();
        void load();
        return;
      }
      setRowErrors((errors) => ({ ...errors, [_id]: res.error }));
    },
    [base, load, loadCandidates, mark, notifyChanged]
  );

  // Several sheets, one request each through the same route (so each keeps the
  // server's checks and audit entry); the list is read once at the end.
  const addMany = useCallback(
    async (list: ICandidate[]) => {
      if (list.length === 0) return;
      setBulkPending(true);
      setNotice(null);
      setBulkNotice(null);
      setRowErrors((errors) => {
        const rest = { ...errors };
        for (const c of list) delete rest[c.player._id];
        return rest;
      });
      const refused: Record<string, string> = {};
      const { added, failures } = await addSequentially(
        list.map((c) => ({ id: c.player._id, name: c.player.name })),
        async (item) => {
          setPendingId(item.id);
          const res = await call<{ adventure: IAdventureView }>(
            `${base}/participants`,
            writeInit('POST', item.id)
          );
          if (res.ok && res.data) {
            setAdventure(res.data.adventure);
            mark(item.id, 'inThis');
            return null;
          }
          refused[item.id] = res.error;
          return res.error;
        }
      );
      setPendingId(null);
      setBulkPending(false);
      setRowErrors((errors) => ({ ...errors, ...refused }));
      setBulkNotice(bulkAddMessage(added.length, failures));
      if (added.length > 0) notifyChanged();
      if (failures.length > 0) {
        void loadCandidates();
        void load();
      }
    },
    [base, load, loadCandidates, mark, notifyChanged]
  );

  const askRemove = useCallback((playerId: string) => {
    setConfirmId(playerId);
    setRemoveError('');
    setHeldRaw(null);
  }, []);

  const cancelRemove = useCallback(() => {
    setConfirmId(null);
    setRemoveError('');
  }, []);

  const remove = useCallback(
    async (playerId: string) => {
      setRemovingId(playerId);
      setRemoveError('');
      const res = await call<{ adventure: IAdventureView }>(
        `${base}/participants`,
        writeInit('DELETE', playerId)
      );
      setRemovingId(null);
      if (res.ok && res.data) {
        setAdventure(res.data.adventure);
        mark(playerId, 'available');
        setConfirmId(null);
        notifyChanged();
        return;
      }
      const entryIds = (res.data as { entryIds?: unknown } | null)?.entryIds;
      if (
        res.status === 409 &&
        Array.isArray(entryIds) &&
        entryIds.every((id) => typeof id === 'string')
      ) {
        // Refused: show which open entries hold her, with the way out.
        setConfirmId(null);
        setHeldRaw({ playerId, entryIds: entryIds as string[] });
        void load();
        return;
      }
      if (res.status === 409) {
        setConfirmId(null);
        void load();
        void loadCandidates();
        return;
      }
      setRemoveError(res.error);
    },
    [base, load, loadCandidates, mark, notifyChanged]
  );

  /** Deletes an open entry; resolves to an error message, or null on success. */
  const removeEntry = useCallback(
    async (entry: ILedgerEntryView) => {
      const res = await call<{ deleted: boolean }>(
        `${base}/ledger/${entry.id}`,
        jsonBody('DELETE', { rev: entry.rev })
      );
      if (res.ok) {
        setAdventure((prev) =>
          prev
            ? { ...prev, ledger: prev.ledger.filter((e) => e.id !== entry.id) }
            : prev
        );
        notifyChanged();
        return null;
      }
      if (res.status === 409) void load();
      return res.error;
    },
    [base, load, notifyChanged]
  );

  const searchPlayers = useCallback(
    async (q: string, signal: AbortSignal) => {
      const res = await call<{ players: IPlayerSearchResult[] }>(
        `${base}/watchers?${new URLSearchParams({ q })}`,
        { signal }
      );
      if (!res.ok || !res.data) throw new Error(res.error);
      return res.data.players;
    },
    [base]
  );

  const writeWatcher = useCallback(
    async (
      method: 'POST' | 'DELETE',
      body: { forumUserId: number } | { forumUserIds: number[] }
    ) => {
      const res = await call<{ adventure: IAdventureView }>(
        `${base}/watchers`,
        jsonBody(method, body)
      );
      if (res.ok && res.data) {
        setAdventure(res.data.adventure);
        notifyChanged();
        return null;
      }
      if (res.status === 409) void load();
      return res.error;
    },
    [base, load, notifyChanged]
  );

  // Entries that still hold the refused character (gone ones drop out).
  const held = heldRaw
    ? {
        playerId: heldRaw.playerId,
        entries: (adventure?.ledger ?? []).filter(
          (e) =>
            e.status === 'open' &&
            e.recipients.some((r) => r.playerId === heldRaw.playerId)
        ),
      }
    : null;

  // Resends the group's undelivered XP (narrator of this adventure or admin;
  // the server decides). The answer carries the fresh adventure.
  const retryXp = useCallback(async () => {
    setRetrying(true);
    setRetryError('');
    const res = await call<{ view: IAdventureView; failed: number }>(
      `${base}/finish/retry`,
      { method: 'POST' }
    );
    setRetrying(false);
    if (!res.ok || !res.data) {
      setRetryError(res.error);
      void load();
      return;
    }
    setAdventure(res.data.view);
    notifyChanged();
    if (res.data.failed > 0) {
      setRetryError(
        'Parte da XP ainda não foi entregue. Tente de novo em instantes.'
      );
    }
  }, [base, load, notifyChanged]);

  const openSheet = useCallback(
    (id: string) => openSheetInForum(id, forumOrigin),
    [forumOrigin]
  );

  return {
    phase,
    identityState,
    refresh,
    adventure,
    me,
    canCreate,
    canEdit,
    reload: load,
    starting,
    startError,
    start,
    editing,
    startEditing,
    stopEditing,
    candidates,
    candidatesState,
    loadCandidates,
    query,
    setQuery,
    pendingId,
    rowErrors,
    notice,
    bulkPending,
    bulkNotice,
    add,
    addMany,
    confirmId,
    removingId,
    removeError,
    askRemove,
    cancelRemove,
    remove,
    held: held && held.entries.length > 0 ? held : null,
    dismissHeld: () => setHeldRaw(null),
    removeEntry,
    retrying,
    retryError,
    retryXp,
    openSheet,
    searchPlayers,
    addWatchers: (ids: number[]) => writeWatcher('POST', { forumUserIds: ids }),
    removeWatcher: (id: number) => writeWatcher('DELETE', { forumUserId: id }),
  };
}
