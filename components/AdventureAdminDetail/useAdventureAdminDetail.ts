'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/app/context/AuthContext';
import {
  AdventureApiError,
  addAdventureParticipant,
  addAdventureWatchers,
  removeAdventureWatcher,
  searchAdventurePlayers,
  deleteAdventure,
  fetchAdventure,
  fetchNarrators,
  removeAdventureParticipant,
  reopenAdventure,
  retryAdventureXp,
  updateAdventure,
  type IAdventureAdminView,
  type INarratorOption,
} from '@/lib/adventureAdminClient';
import { sanitizeAdventureTitle } from '@/lib/adventure';
import {
  addSequentially,
  bulkAddMessage,
  type IBulkItem,
} from '@/lib/adventureFormat';

export type AdventureDetailAccess = 'ok' | 'anonymous' | 'denied';
export type AdventureDetailPhase =
  'loading' | 'error' | 'notfound' | 'denied' | 'ready';

export interface IDetailNotice {
  tone: 'success' | 'error' | 'info';
  text: string;
}

const SUCCESS_MS = 8000;
const CREATED_NOTICE =
  'Aventura criada. Para o grupo aparecer no tópico, o primeiro post precisa do [aventura].';
const OFFLINE = 'Sem resposta do servidor. Nada foi alterado; tente de novo.';
// The server's wording for a stale `expectedUpdatedAt`.
const isConflict = (error: AdventureApiError) =>
  error.status === 409 && error.message.startsWith('A aventura mudou');

interface IOptions {
  topicId: number;
  initialView: IAdventureAdminView | null;
  narrators: INarratorOption[] | null;
  access: AdventureDetailAccess;
  canWrite: boolean;
  justCreated: boolean;
}

/**
 * State and actions of the admin adventure detail. Every action returns the
 * fresh view from the server, which replaces the one on screen (its
 * `updatedAt` is the optimistic-lock version of the next save).
 */
export const useAdventureAdminDetail = ({
  topicId,
  initialView,
  narrators: initialNarrators,
  access,
  canWrite: serverCanWrite,
  justCreated,
}: IOptions) => {
  const router = useRouter();
  const { user } = useAuth();

  // Same rule as the list: opened logged out, then logged in on the spot.
  const allowed = access === 'ok' || !!user?.canManageAdventures;
  const denied = access === 'denied' || (!!user && !user.canManageAdventures);
  const canWrite =
    serverCanWrite ||
    (access === 'anonymous' && typeof user?.forumUserId === 'number');

  const [view, setView] = useState<IAdventureAdminView | null>(initialView);
  const [loadFailure, setLoadFailure] = useState<'error' | 'notfound' | null>(
    null
  );
  const [attempt, setAttempt] = useState(0);
  const [narrators, setNarrators] = useState<INarratorOption[]>(
    initialNarrators ?? []
  );
  const [draft, setDraft] = useState<{ title?: string; narrator?: number }>({});
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const [notice, setNotice] = useState<IDetailNotice | null>(
    justCreated ? { tone: 'info', text: CREATED_NOTICE } : null
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [modal, setModal] = useState<'reopen' | 'delete' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  // Removal refused: open ledger entries hold the character.
  const [heldRaw, setHeldRaw] = useState<{
    playerId: string;
    entryIds: string[];
  } | null>(null);
  // Bumped after every attempt, so the open picker asks the server again.
  const [candidatesVersion, setCandidatesVersion] = useState(0);

  // The one-shot `?criada=1` signal is spent: keep a reload from repeating it.
  useEffect(() => {
    if (justCreated) {
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, [justCreated]);

  // Success feedback fades; errors and the creation hint wait for a dismissal.
  useEffect(() => {
    if (notice?.tone !== 'success') return;
    const timer = setTimeout(() => setNotice(null), SUCCESS_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const needsLoad = allowed && view === null && loadFailure === null;
  useEffect(() => {
    if (!needsLoad) return;
    const controller = new AbortController();
    fetchAdventure(topicId, controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setView(next);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        setLoadFailure(
          error instanceof AdventureApiError && error.status === 404
            ? 'notfound'
            : 'error'
        );
      });
    return () => controller.abort();
  }, [needsLoad, topicId, attempt]);

  useEffect(() => {
    if (!allowed || narrators.length > 0) return;
    const controller = new AbortController();
    fetchNarrators(controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setNarrators(next);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [allowed, narrators.length]);

  const phase: AdventureDetailPhase = denied
    ? 'denied'
    : view
      ? 'ready'
      : (loadFailure ?? 'loading');

  const reload = async () => {
    try {
      setView(await fetchAdventure(topicId));
    } catch {
      // The screen keeps what it had; the next action will say what is wrong.
    }
  };

  const messageOf = (error: unknown) =>
    error instanceof AdventureApiError ? error.message : OFFLINE;

  /** Runs one write; resolves true on success. Ignores clicks while busy. */
  const run = async (
    key: string,
    action: () => Promise<IAdventureAdminView>,
    options: {
      success?: string;
      onError?: (error: unknown) => void;
    } = {}
  ) => {
    if (busyRef.current || !canWrite) return false;
    busyRef.current = true;
    setBusy(key);
    setNotice(null);
    setFormError(null);
    try {
      setView(await action());
      if (options.success) {
        setNotice({ tone: 'success', text: options.success });
      }
      return true;
    } catch (error) {
      if (error instanceof AdventureApiError && error.status === 409) {
        void reload();
      }
      if (options.onError) options.onError(error);
      else setNotice({ tone: 'error', text: messageOf(error) });
      return false;
    } finally {
      busyRef.current = false;
      setBusy(null);
      setCandidatesVersion((value) => value + 1);
    }
  };

  // ── Data form ──
  const titleValue = draft.title ?? view?.topicTitle ?? '';
  const narratorValue = draft.narrator ?? view?.narrator.forumUserId ?? null;
  const titleDirty =
    !!view &&
    draft.title !== undefined &&
    // Same cleaning as the server, so a title that normalizes to the saved
    // one is not a change.
    (sanitizeAdventureTitle(draft.title) ?? '') !== (view.topicTitle ?? '');
  const narratorDirty =
    !!view &&
    draft.narrator !== undefined &&
    draft.narrator !== view.narrator.forumUserId;
  const dirty = titleDirty || narratorDirty;

  const setTitle = (title: string) => {
    setDraft((current) => ({ ...current, title }));
    setFormError(null);
  };
  const setNarrator = (narrator: number) => {
    setDraft((current) => ({ ...current, narrator }));
    setFormError(null);
  };
  const discard = () => {
    setDraft({});
    setFormError(null);
  };

  const save = () => {
    if (!view || !dirty) return;
    return run(
      'save',
      () =>
        updateAdventure(topicId, {
          ...(titleDirty ? { title: sanitizeAdventureTitle(draft.title) } : {}),
          ...(narratorDirty ? { narratorForumUserId: draft.narrator } : {}),
          expectedUpdatedAt: view.updatedAt,
        }),
      {
        success: 'Alterações salvas.',
        onError: (error) => {
          if (error instanceof AdventureApiError && isConflict(error)) {
            setDraft({});
            setNotice({
              tone: 'error',
              text: 'A aventura foi alterada por outra pessoa enquanto você editava. Recarreguei os dados; refaça a alteração se ainda fizer sentido.',
            });
            return;
          }
          setFormError(messageOf(error));
        },
      }
    ).then((ok) => {
      if (ok) setDraft({});
    });
  };

  // ── Group ──
  // Several sheets go through the single-sheet route one by one, so each keeps
  // the server's checks and its own audit entry. One reload at the end.
  const addMany = async (items: IBulkItem[]) => {
    let outcome: Awaited<ReturnType<typeof addSequentially>> | null = null;
    let refreshFailed = false;
    const ok = await run('add:many', async () => {
      outcome = await addSequentially(items, async (item) => {
        try {
          await addAdventureParticipant(topicId, item.id);
          return null;
        } catch (error) {
          return messageOf(error);
        }
      });
      try {
        return await fetchAdventure(topicId);
      } catch (error) {
        // Sheets may already be in: keep the screen and report it below.
        if (!view) throw error;
        refreshFailed = true;
        return view;
      }
    });
    if (ok && outcome) {
      const done = outcome as Awaited<ReturnType<typeof addSequentially>>;
      setNotice(
        bulkAddMessage(done.added.length, done.failures, refreshFailed)
      );
    }
  };

  const remove = async (playerId: string, name: string) => {
    setHeldRaw(null);
    const ok = await run(
      'remove:' + playerId,
      () => removeAdventureParticipant(topicId, playerId),
      {
        success: `${name} saiu do grupo.`,
        onError: (error) => {
          const ids =
            error instanceof AdventureApiError
              ? (error.data as { entryIds?: unknown }).entryIds
              : undefined;
          if (Array.isArray(ids) && ids.every((i) => typeof i === 'string')) {
            setRemoving(null);
            setHeldRaw({ playerId, entryIds: ids as string[] });
          } else setNotice({ tone: 'error', text: messageOf(error) });
        },
      }
    );
    if (ok) setRemoving(null);
  };

  const writeWatcher = async (
    action: () => Promise<IAdventureAdminView>
  ): Promise<string | null> => {
    let failure = 'Aguarde a operação em andamento.';
    const ok = await run('watcher', action, {
      onError: (error) => {
        failure = messageOf(error);
      },
    });
    return ok ? null : failure;
  };

  const retryXp = () =>
    run('retry', () => retryAdventureXp(topicId), {
      success: 'Pedido de reenvio concluído. Confira a situação de cada XP.',
    });

  // ── Critical actions ──
  const closeModal = () => {
    if (busyRef.current) return;
    setModal(null);
    setDeleteError(null);
  };

  const reopen = async () => {
    const ok = await run('reopen', () => reopenAdventure(topicId), {
      success: 'Aventura reaberta. Ela voltou para Em andamento.',
      onError: (error) => {
        setModal(null);
        setNotice({ tone: 'error', text: messageOf(error) });
      },
    });
    if (ok) setModal(null);
  };

  const confirmDelete = async (typed?: string) => {
    if (busyRef.current || !canWrite) return;
    busyRef.current = true;
    setBusy('delete');
    setDeleteError(null);
    try {
      await deleteAdventure(topicId, typed);
      // Stays busy while the route changes: no second delete can be sent.
      router.push(`/aventuras?excluida=${topicId}`);
    } catch (error) {
      busyRef.current = false;
      setBusy(null);
      setDeleteError(messageOf(error));
      if (error instanceof AdventureApiError && error.status === 409) {
        void reload();
      }
    }
  };

  // The saved narrator may be missing from the eligible list (role changed).
  const narratorOptions: INarratorOption[] =
    view && !narrators.some((n) => n.forumUserId === view.narrator.forumUserId)
      ? [
          {
            forumUserId: view.narrator.forumUserId,
            username: view.narrator.username,
            role: view.narrator.role ?? 'narrator',
            linked: true,
          },
          ...narrators,
        ]
      : narrators;

  return {
    phase,
    view,
    canWrite,
    narrators: narratorOptions,
    busy,
    notice,
    dismissNotice: () => setNotice(null),
    retryLoad: () => {
      setLoadFailure(null);
      setAttempt((value) => value + 1);
    },
    form: {
      title: titleValue,
      narrator: narratorValue,
      dirty,
      error: formError,
      setTitle,
      setNarrator,
      discard,
      save,
    },
    group: {
      pickerOpen,
      openPicker: () => setPickerOpen(true),
      closePicker: () => setPickerOpen(false),
      candidatesVersion,
      removing,
      held: heldRaw
        ? {
            playerId: heldRaw.playerId,
            entries: (view?.ledger ?? []).filter(
              (e) =>
                e.status === 'open' &&
                e.recipients.some((r) => r.playerId === heldRaw.playerId)
            ),
          }
        : null,
      dismissHeld: () => setHeldRaw(null),
      askRemove: setRemoving,
      addMany,
      remove,
      retryXp,
      searchPlayers: (query: string, signal: AbortSignal) =>
        searchAdventurePlayers(topicId, query, signal),
      addWatchers: (ids: number[]) =>
        writeWatcher(() => addAdventureWatchers(topicId, ids)),
      removeWatcher: (id: number) =>
        writeWatcher(() => removeAdventureWatcher(topicId, id)),
    },
    modal,
    openReopen: () => setModal('reopen'),
    openDelete: () => setModal('delete'),
    closeModal,
    reopen,
    confirmDelete,
    deleteError,
  };
};
