'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  IAdventureView,
  IFinishLine,
  IFinishSummary,
} from '@/services/adventure.service';
import { useEmbedIdentity } from '@/hooks/useEmbedIdentity';
import { postToHost } from '@/lib/embedHost';
import {
  buildFinishBody,
  finishReason,
  receiptRange,
  targetValue,
} from '@/lib/adventureFinish';
import type { IReceiptLine, IReceiptTarget } from '@/lib/adventureFinish';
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

const post = (body?: unknown): RequestInit => ({
  method: 'POST',
  ...(body === undefined
    ? {}
    : {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }),
});

export function useAdventureFinish({
  topicId,
  forumOrigin,
  initialAdventure,
  pools,
}: {
  topicId: number;
  forumOrigin?: string;
  initialAdventure: IAdventureView | null;
  /** XP pool of each sheet, read on the server (the public view lacks it). */
  pools: Record<string, number>;
}) {
  const { state: identityState, refresh } = useEmbedIdentity({ forumOrigin });
  const base = `/api/embed/adventures/${topicId}`;

  const [phase, setPhase] = useState<Phase>('loading');
  const [adventure, setAdventure] = useState(initialAdventure);
  const [me, setMe] = useState<IReadResponse['me']>(null);
  const [canFinish, setCanFinish] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [lines, setLines] = useState<IReceiptLine[]>([]);
  // Typed per-character adjustments, by sheet id (a key means "adjusting").
  const [adjust, setAdjust] = useState<Record<string, string>>({});
  const [step, setStep] = useState<FinishStep>('form');
  const [error, setError] = useState('');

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
    const res = await call<IReadResponse>(base);
    if (seq === readSeq.current) applyRead(res);
  }, [base, applyRead]);

  // The permission flags depend on who is reading: read once the handshake
  // ends (identified, or answered "nobody").
  useEffect(() => {
    if (identityState === 'unknown' || identityState === 'failed') return;
    const seq = ++readSeq.current;
    void call<IReadResponse>(base).then((res) => {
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

  const values = targets.map((t) => targetValue(lines, t, adjust[t.id]));
  const invalid = values.some((v) => 'err' in v);
  const groupTotal = values.reduce((sum, v) => sum + ('n' in v ? v.n : 0), 0);
  const receivers = values.filter((v) => 'n' in v && v.n > 0).length;
  const levelUps = targets.filter((t, i) => {
    const v = values[i];
    return (
      'n' in v &&
      xpProgress(t.level, t.xp + v.n).earned > xpProgress(t.level, t.xp).earned
    );
  }).length;
  const range = receiptRange(lines, targets);
  const reason = finishReason(topicId, adventure?.topicTitle);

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

  const addLine = (line: IReceiptLine) => setLines((prev) => [...prev, line]);
  const removeLine = (index: number) =>
    setLines((prev) => prev.filter((_, at) => at !== index));

  const setAdjustment = (id: string, text: string) =>
    setAdjust((prev) => ({ ...prev, [id]: text }));
  const clearAdjustment = (id: string) =>
    setAdjust((prev) => {
      const rest = { ...prev };
      delete rest[id];
      return rest;
    });

  const review = () => {
    if (invalid) return;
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
    const body = buildFinishBody(lines, targets, adjust);
    if (!body) return;
    setStep('sending');
    setError('');
    const res = await call<IFinishSummary>(`${base}/finish`, post(body));
    if (res.ok && res.data) {
      absorb(res.data);
      setJustFinished(true);
      setCanFinish(false);
      setStep('form');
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
    const res = await call<IFinishSummary>(`${base}/finish/retry`, post());
    setRetrying(false);
    if (!res.ok || !res.data) {
      setRetryError(res.error);
      return;
    }
    absorb(res.data);
  };

  const reopen = async () => {
    setReopening(true);
    setReopenError('');
    const res = await call<{ adventure: IAdventureView }>(
      `${base}/reopen`,
      post()
    );
    setReopening(false);
    if (!res.ok || !res.data) {
      setReopenError(res.error);
      return;
    }
    setJustFinished(false);
    setGranted({});
    setLines([]);
    setAdjust({});
    setStep('form');
    await load();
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
    values,
    invalid,
    groupTotal,
    receivers,
    levelUps,
    range,
    reason,
    lines,
    addLine,
    removeLine,
    adjust,
    setAdjustment,
    clearAdjustment,
    step,
    setStep,
    error,
    review,
    send,
    granted,
    justFinished,
    retry,
    retrying,
    retryError,
    reopen,
    reopening,
    reopenError,
    closeModal,
  };
}
