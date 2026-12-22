'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  IAdventureView,
  ILedgerEntryView,
} from '@/services/adventure.service';
import type { IGrantPerson } from '@/lib/adventureGrantForm';
import type { ILedgerInput } from '@/lib/adventureLedger';
import { useEmbedIdentity } from '@/hooks/useEmbedIdentity';
import { postToHost } from '@/lib/embedHost';
import { apiCall, jsonBody } from '@/lib/adventureApi';
import type { IApiResult } from '@/lib/adventureApi';

type Phase = 'loading' | 'ready' | 'error';

interface IReadResponse {
  adventure: IAdventureView | null;
  me: { forumUserId: number; username: string } | null;
  canEdit: boolean;
  isAdmin: boolean;
}

/** A member of the group, as the grant screens list them. */
export interface IGrantParticipant extends IGrantPerson {
  image?: string;
  className: string;
  owner?: string;
  /** The narrator's own sheet (or the editor's): the server refuses it. */
  blocked: boolean;
}

export interface IGrantSaved {
  entry: ILedgerEntryView;
  edited: boolean;
  /** Names of marked people left out for receiving nothing. */
  dropped: string[];
}

export type SaveResult =
  { ok: true; entry: ILedgerEntryView } | { ok: false; error: string };

const sameUser = (a?: string, b?: string) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/**
 * State of the "Dar XP" / "Dar item" modal: who is looking (forum handshake),
 * the adventure and its ledger, and the writes (create, edit, delete). The
 * form state lives in the forms, so a reload after a 409 keeps what was typed.
 */
export function useAdventureGrant({
  kind,
  topicId,
  forumOrigin,
  initialAdventure,
  initialEditId = '',
}: {
  kind: 'xp' | 'item';
  topicId: number;
  forumOrigin?: string;
  initialAdventure: IAdventureView | null;
  /** Entry to edit as soon as the screen opens ('' for none). */
  initialEditId?: string;
}) {
  const { state: identityState, refresh } = useEmbedIdentity({ forumOrigin });
  const base = `/api/embed/adventures/${topicId}`;

  const [phase, setPhase] = useState<Phase>('loading');
  const [adventure, setAdventure] = useState(initialAdventure);
  const [me, setMe] = useState<IReadResponse['me']>(null);
  const [canEdit, setCanEdit] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  // The adventure changed under the screen (409); writes wait for a reload.
  const [conflict, setConflict] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(
    initialEditId || null
  );
  const [saved, setSaved] = useState<IGrantSaved | null>(null);
  // Bumped to remount the form with empty fields ("Registrar outro").
  const [formKey, setFormKey] = useState(0);

  const readSeq = useRef(0);

  const applyRead = useCallback((res: IApiResult<IReadResponse>) => {
    if (!res.ok || !res.data) {
      setPhase((current) => (current === 'ready' ? current : 'error'));
      return;
    }
    setAdventure(res.data.adventure);
    setMe(res.data.me);
    setCanEdit(res.data.canEdit);
    setIsAdmin(res.data.isAdmin);
    setPhase('ready');
  }, []);

  const load = useCallback(async () => {
    const seq = ++readSeq.current;
    const res = await apiCall<IReadResponse>(base);
    if (seq === readSeq.current) applyRead(res);
  }, [base, applyRead]);

  // The permission flags depend on who is reading: read once the handshake
  // ends (identified, or answered "nobody").
  useEffect(() => {
    if (identityState === 'unknown' || identityState === 'failed') return;
    const seq = ++readSeq.current;
    void apiCall<IReadResponse>(base).then((res) => {
      if (seq === readSeq.current) applyRead(res);
    });
  }, [identityState, base, applyRead]);

  const participants: IGrantParticipant[] = useMemo(
    () =>
      (adventure?.participants ?? []).map((p) => ({
        id: p.player._id,
        name: p.player.name,
        level: p.player.level,
        image: p.player.image,
        className: p.player.class,
        owner: p.player.ownerUsername,
        blocked:
          sameUser(p.player.ownerUsername, adventure?.narrator.username) ||
          sameUser(p.player.ownerUsername, me?.username),
      })),
    [adventure, me]
  );

  const ledger = useMemo(() => adventure?.ledger ?? [], [adventure]);
  const found = ledger.find((e) => e.id === editingId);
  // Only an open entry of this screen's kind can be edited here: a stale or
  // hand-typed `?edit=` for another kind (or an already delivered entry) opens
  // the clean form instead.
  const editing =
    found && found.kind === kind && found.status === 'open' ? found : null;
  const effectiveEditId = editing || !found ? editingId : null;

  const upsert = (entry: ILedgerEntryView) =>
    setAdventure((prev) => {
      if (!prev) return prev;
      const has = prev.ledger.some((e) => e.id === entry.id);
      return {
        ...prev,
        ledger: has
          ? prev.ledger.map((e) => (e.id === entry.id ? entry : e))
          : [...prev.ledger, entry],
      };
    });

  const save = async (
    body: ILedgerInput,
    target: ILedgerEntryView | null
  ): Promise<SaveResult> => {
    // The post is fixed when the entry is created; an edit keeps it.
    const { forumPostId, ...rest } = body;
    const res = target
      ? await apiCall<{ entry: ILedgerEntryView }>(
          `${base}/ledger/${target.id}`,
          jsonBody('PATCH', { ...rest, rev: target.rev })
        )
      : await apiCall<{ entry: ILedgerEntryView }>(
          `${base}/ledger`,
          jsonBody('POST', { ...rest, forumPostId })
        );
    if (res.ok && res.data) {
      upsert(res.data.entry);
      setConflict(false);
      return { ok: true, entry: res.data.entry };
    }
    if (res.status === 409) setConflict(true);
    return { ok: false, error: res.error };
  };

  /** Deletes an open entry; returns an error message, or null on success. */
  const remove = async (entry: ILedgerEntryView): Promise<string | null> => {
    const res = await apiCall<{ deleted: boolean }>(
      `${base}/ledger/${entry.id}`,
      jsonBody('DELETE', { rev: entry.rev })
    );
    if (res.ok) {
      setAdventure((prev) =>
        prev
          ? { ...prev, ledger: prev.ledger.filter((e) => e.id !== entry.id) }
          : prev
      );
      if (editingId === entry.id) setEditingId(null);
      return null;
    }
    if (res.status === 409) setConflict(true);
    return res.error;
  };

  /** Reads the adventure again; what the forms hold stays on screen. */
  const reloadAdventure = async () => {
    setReloading(true);
    await load();
    setConflict(false);
    setReloading(false);
  };

  const closeModal = useCallback(
    () => postToHost(forumOrigin, { type: 'modal:close' }),
    [forumOrigin]
  );

  const another = () => {
    setSaved(null);
    setEditingId(null);
    setFormKey((k) => k + 1);
  };

  return {
    phase,
    identityState,
    refresh,
    reload: () => {
      setPhase('loading');
      void load();
    },
    adventure,
    me,
    canEdit,
    isAdmin,
    participants,
    ledger,
    conflict,
    reloading,
    reloadAdventure,
    editing,
    editingId: effectiveEditId,
    // The entry being edited vanished (deleted or consolidated elsewhere).
    editingGone: editingId !== null && !found,
    startEdit: (entry: ILedgerEntryView) => {
      setSaved(null);
      setEditingId(entry.id);
    },
    stopEdit: () => setEditingId(null),
    saved,
    setSaved,
    formKey,
    another,
    save,
    remove,
    closeModal,
  };
}
