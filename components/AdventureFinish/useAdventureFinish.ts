'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  IAdventureView,
  IFinishLine,
  IFinishSummary,
  ILedgerEntryView,
} from '@/services/adventure.service';
import { useEmbedIdentity } from '@/hooks/useEmbedIdentity';
import { postToHost } from '@/lib/embedHost';
import { apiCall, jsonBody } from '@/lib/adventureApi';
import type { IApiResult } from '@/lib/adventureApi';
import { finishReason } from '@/lib/adventureFinish';
import type { IReceiptLine, IReceiptTarget } from '@/lib/adventureFinish';
import { finishBodyFor, planFinish } from '@/lib/adventureFinishPlan';
import type { IBonusDraft, IPlanArgs } from '@/lib/adventureFinishPlan';
import type { ILedgerEntryLike } from '@/lib/adventureLedger';
import { xpProgress } from '@/lib/xp';

type Phase = 'loading' | 'ready' | 'error';
export type FinishStep = 'form' | 'confirm' | 'sending';

interface IReadResponse {
  adventure: IAdventureView | null;
  me: { forumUserId: number; username: string } | null;
  canEdit: boolean;
  canFinish: boolean;
  isAdmin: boolean;
}

interface IDraft {
  lines: IReceiptLine[];
  bonus: Record<string, IBonusDraft>;
  gilAll: string;
  gilAdjust: Record<string, string>;
}

const EMPTY_DRAFT: IDraft = { lines: [], bonus: {}, gilAll: '', gilAdjust: {} };
const draftKey = (topicId: number) => `ifdb-finish-draft-${topicId}`;

// The draft survives a trip to "Editar" (another page of the same modal).
function readDraft(topicId: number): IDraft {
  if (typeof window === 'undefined') return EMPTY_DRAFT;
  try {
    const raw = window.sessionStorage.getItem(draftKey(topicId));
    if (!raw) return EMPTY_DRAFT;
    const d = JSON.parse(raw) as Partial<IDraft>;
    return {
      lines: Array.isArray(d.lines) ? d.lines : [],
      bonus: d.bonus && typeof d.bonus === 'object' ? d.bonus : {},
      gilAll: typeof d.gilAll === 'string' ? d.gilAll : '',
      gilAdjust:
        d.gilAdjust && typeof d.gilAdjust === 'object' ? d.gilAdjust : {},
    };
  } catch {
    return EMPTY_DRAFT;
  }
}

const writeDraft = (topicId: number, draft: IDraft | null) => {
  try {
    if (draft) {
      window.sessionStorage.setItem(draftKey(topicId), JSON.stringify(draft));
    } else window.sessionStorage.removeItem(draftKey(topicId));
  } catch {
    // Storage may be blocked in the embed: the draft just does not persist.
  }
};

const sameUser = (a?: string, b?: string) =>
  !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** The server refuses a finish whose ledger changed since the receipt opened. */
const isSealError = (error: string) =>
  error.startsWith('Os lançamentos mudaram');

const asLike = (e: ILedgerEntryView): ILedgerEntryLike => ({
  _id: e.id,
  rev: e.rev,
  status: e.status,
  kind: e.kind,
  ...(e.reason ? { reason: e.reason } : {}),
  ...(e.forumPostId !== undefined ? { forumPostId: e.forumPostId } : {}),
  recipients: e.recipients,
});

export function useAdventureFinish({
  topicId,
  forumOrigin,
  initialAdventure,
  pools,
  post,
}: {
  topicId: number;
  forumOrigin?: string;
  initialAdventure: IAdventureView | null;
  /** XP pool of each sheet, read on the server (the public view lacks it). */
  pools: Record<string, number>;
  /** Forum post the finish was started from (kept on the round), or 0. */
  post: number;
}) {
  const { state: identityState, refresh } = useEmbedIdentity({ forumOrigin });
  const base = `/api/embed/adventures/${topicId}`;

  const [phase, setPhase] = useState<Phase>('loading');
  const [adventure, setAdventure] = useState(initialAdventure);
  const [me, setMe] = useState<IReadResponse['me']>(null);
  const [canFinish, setCanFinish] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [draft, setDraft] = useState<IDraft>(() => readDraft(topicId));
  const [step, setStep] = useState<FinishStep>('form');
  const [error, setError] = useState('');
  // The ledger changed under the receipt (seal refused): nothing was sent.
  const [sealMismatch, setSealMismatch] = useState(false);

  // Level info the server returned while finishing (only this session has it).
  const [granted, setGranted] = useState<Record<string, IFinishLine>>({});
  const [justFinished, setJustFinished] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState('');
  const [reopening, setReopening] = useState(false);
  const [reopenError, setReopenError] = useState('');

  const readSeq = useRef(0);

  const applyRead = useCallback((res: IApiResult<IReadResponse>) => {
    if (!res.ok || !res.data) {
      setPhase((current) => (current === 'ready' ? current : 'error'));
      return;
    }
    setAdventure(res.data.adventure);
    setMe(res.data.me);
    setCanEdit(res.data.canEdit);
    setCanFinish(res.data.canFinish);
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

  const targets: IReceiptTarget[] = useMemo(
    () =>
      (adventure?.participants ?? []).map((p) => ({
        id: p.player._id,
        name: p.player.name,
        level: p.player.level,
        xp: pools[p.player._id] ?? 0,
      })),
    [adventure, pools]
  );

  // Entries still open: what this finish consolidates.
  const openLedger = useMemo(
    () => (adventure?.ledger ?? []).filter((e) => e.status === 'open'),
    [adventure]
  );
  const ledgerLike = useMemo(() => openLedger.map(asLike), [openLedger]);

  const planArgs: IPlanArgs = {
    targets,
    lines: draft.lines,
    ledger: ledgerLike,
    bonus: draft.bonus,
    gilAll: draft.gilAll,
    gilAdjust: draft.gilAdjust,
  };
  const plan = planFinish(planArgs);

  const levelUps = targets.filter((t, i) => {
    const xp = plan.people[i]?.xpTotal ?? 0;
    return (
      xpProgress(t.level, t.xp + xp).earned > xpProgress(t.level, t.xp).earned
    );
  }).length;
  const reason = finishReason(topicId, adventure?.topicTitle);

  // The narrator never pays their own sheet: the server answers 403.
  const ownSheets = (adventure?.participants ?? [])
    .filter(
      (p) =>
        sameUser(p.player.ownerUsername, adventure?.narrator.username) ||
        sameUser(p.player.ownerUsername, me?.username)
    )
    .map((p) => p.player.name);

  useEffect(() => {
    if (phase !== 'ready' || justFinished) return;
    writeDraft(topicId, draft);
  }, [topicId, draft, phase, justFinished]);

  const closeModal = useCallback(
    () => postToHost(forumOrigin, { type: 'modal:close' }),
    [forumOrigin]
  );

  // Esc: the confirmation steps back; while sending it does nothing; on the
  // form it is left to EmbedCloseBridge, which closes the forum's modal.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if (step === 'sending') {
        event.preventDefault();
      } else if (step === 'confirm') {
        event.preventDefault();
        setStep('form');
      }
    };
    // Capture phase: runs before EmbedCloseBridge's listener, whatever the
    // order they were registered in, so its `defaultPrevented` check sees it.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [step]);

  const patch = (next: Partial<IDraft>) =>
    setDraft((prev) => ({ ...prev, ...next }));
  const addLine = (line: IReceiptLine) =>
    setDraft((prev) => ({ ...prev, lines: [...prev.lines, line] }));
  const removeLine = (index: number) =>
    setDraft((prev) => ({
      ...prev,
      lines: prev.lines.filter((_, at) => at !== index),
    }));

  const setGilAll = (gilAll: string) => patch({ gilAll });
  const setGilAdjust = (id: string, text: string) =>
    setDraft((prev) => ({
      ...prev,
      gilAdjust: { ...prev.gilAdjust, [id]: text },
    }));
  const clearGilAdjust = (id: string) =>
    setDraft((prev) => {
      const rest = { ...prev.gilAdjust };
      delete rest[id];
      return { ...prev, gilAdjust: rest };
    });

  const setBonus = (id: string, next: Partial<IBonusDraft>) =>
    setDraft((prev) => ({
      ...prev,
      bonus: {
        ...prev.bonus,
        [id]: { ...(prev.bonus[id] ?? { xp: '', reason: '' }), ...next },
      },
    }));
  const clearBonus = (id: string) =>
    setDraft((prev) => {
      const rest = { ...prev.bonus };
      delete rest[id];
      return { ...prev, bonus: rest };
    });

  const review = () => {
    if (plan.invalid || ownSheets.length) return;
    setError('');
    setStep('confirm');
  };

  const absorb = (summary: IFinishSummary) => {
    setAdventure(summary.view);
    setGranted((prev) => ({
      ...prev,
      ...Object.fromEntries(summary.lines.map((l) => [l.playerId, l])),
    }));
  };

  const send = async () => {
    const body = finishBodyFor(planArgs);
    if (!body) return;
    setStep('sending');
    setError('');
    const res = await apiCall<IFinishSummary>(
      `${base}/finish`,
      jsonBody('POST', { ...body, ...(post ? { finishPostId: post } : {}) })
    );
    if (res.ok && res.data) {
      absorb(res.data);
      writeDraft(topicId, null);
      setJustFinished(true);
      setCanFinish(false);
      setStep('form');
      return;
    }
    if (res.status === 409 && isSealError(res.error)) {
      // Nothing was delivered. Read the ledger again; the draft stays.
      setSealMismatch(true);
      setStep('form');
      await load();
      return;
    }
    setStep('confirm');
    setError(res.error);
    // Someone finished it first: show what is recorded now.
    if (res.status === 409) void load();
  };

  const retry = async () => {
    setRetrying(true);
    setRetryError('');
    const res = await apiCall<IFinishSummary>(
      `${base}/finish/retry`,
      jsonBody('POST', {})
    );
    setRetrying(false);
    if (!res.ok || !res.data) {
      setRetryError(res.error);
      void load();
      return;
    }
    absorb(res.data);
  };

  const reopen = async () => {
    setReopening(true);
    setReopenError('');
    const res = await apiCall<{ adventure: IAdventureView }>(
      `${base}/reopen`,
      jsonBody('POST', {})
    );
    setReopening(false);
    if (!res.ok || !res.data) {
      setReopenError(res.error);
      void load();
      return;
    }
    setJustFinished(false);
    setGranted({});
    setDraft(EMPTY_DRAFT);
    setStep('form');
    setSealMismatch(false);
    await load();
  };

  /** Deletes an open entry; resolves to an error message, or null on success. */
  const removeEntry = async (entry: ILedgerEntryView) => {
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
      return null;
    }
    if (res.status === 409) void load();
    return res.error;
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
    canFinish,
    isAdmin,
    targets,
    openLedger,
    plan,
    levelUps,
    reason,
    ownSheets,
    lines: draft.lines,
    addLine,
    removeLine,
    gilAll: draft.gilAll,
    setGilAll,
    gilAdjust: draft.gilAdjust,
    setGilAdjust,
    clearGilAdjust,
    bonus: draft.bonus,
    setBonus,
    clearBonus,
    step,
    setStep,
    error,
    review,
    send,
    sealMismatch,
    dismissSeal: () => setSealMismatch(false),
    granted,
    justFinished,
    retry,
    retrying,
    retryError,
    reopen,
    reopening,
    reopenError,
    removeEntry,
    closeModal,
  };
}
