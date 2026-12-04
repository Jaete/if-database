'use client';

import { useEffect, useRef, useState } from 'react';
import type { QuestionStatus } from '@/db/questions/question';
import type { IQuestionView } from '@/lib/questionView';
import { QUESTION_ANSWER_MAX } from '@/lib/questionState';

type Mode = 'view' | 'edit';
type FocusTarget = 'edit' | 'field' | 'conflict' | 'confirm';

export interface IConflict {
  current: IQuestionView;
  /** O que a pessoa estava fazendo quando a dúvida mudou. */
  source: 'answer' | 'status';
}

type Outcome =
  | { kind: 'ok'; question: IQuestionView }
  | { kind: 'conflict'; current: IQuestionView }
  | { kind: 'error'; message: string };

const NETWORK_ERROR = 'A conexão caiu antes de a resposta chegar.';

// A API devolve o documento do banco; o histórico e o id não servem à tela.
const clean = (doc: IQuestionView): IQuestionView => {
  const copy = { ...doc } as IQuestionView & {
    history?: unknown;
    _id?: unknown;
  };
  delete copy.history;
  delete copy._id;
  return copy;
};

async function patchQuestion(
  key: string,
  rev: number,
  body: { answer?: string; status?: QuestionStatus }
): Promise<Outcome> {
  try {
    const response = await fetch(`/api/questions/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...body, rev }),
    });
    const payload = await response.json().catch(() => null);
    if (response.ok && payload?.question) {
      return { kind: 'ok', question: clean(payload.question) };
    }
    if (response.status === 409 && payload?.current) {
      return { kind: 'conflict', current: clean(payload.current) };
    }
    return {
      kind: 'error',
      message:
        typeof payload?.error === 'string'
          ? payload.error
          : 'O servidor não aceitou a gravação.',
    };
  } catch {
    return { kind: 'error', message: NETWORK_ERROR };
  }
}

/** Rascunho, gravação e conflito de um cartão. A tela só desenha. */
export const useQuestionCard = (
  question: IQuestionView,
  onChange: (question: IQuestionView) => void,
  onDirtyChange?: (key: string, dirty: boolean) => void
) => {
  const answer = question.answer ?? '';
  const [mode, setMode] = useState<Mode>(answer ? 'view' : 'edit');
  const [draft, setDraft] = useState(answer);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<IConflict | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [flash, setFlash] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const conflictRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const focusRef = useRef<FocusTarget | null>(null);

  // O servidor apara o texto, então é o tamanho aparado que conta no limite.
  const length = draft.trim().length;
  const over = length > QUESTION_ANSWER_MAX;
  const near = length >= QUESTION_ANSWER_MAX * 0.9 && !over;
  const dirty = draft !== answer;
  const key = question.key;
  useEffect(() => {
    onDirtyChange?.(key, dirty);
    return () => onDirtyChange?.(key, false);
  }, [key, dirty, onDirtyChange]);

  const canSave = !saving && !over && dirty && (!!draft.trim() || !!answer);

  // Leva o foco para onde a ação anterior prometeu, depois do render.
  useEffect(() => {
    const target = focusRef.current;
    if (!target) return;
    focusRef.current = null;
    const node =
      target === 'edit'
        ? editRef.current
        : target === 'conflict'
          ? conflictRef.current
          : target === 'confirm'
            ? confirmRef.current
            : fieldRef.current;
    node?.focus();
    if (target === 'field' && fieldRef.current) {
      const end = fieldRef.current.value.length;
      fieldRef.current.setSelectionRange(end, end);
    }
  });

  // O campo cresce com o texto; o teto fica no CSS.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${field.scrollHeight + field.offsetHeight - field.clientHeight}px`;
  }, [draft, mode]);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(false), 2600);
    return () => clearTimeout(timer);
  }, [flash]);

  const adopt = (current: IQuestionView) => {
    onChange(current);
    const next = current.answer ?? '';
    setDraft(next);
    setMode(next ? 'view' : 'edit');
    focusRef.current = next ? 'edit' : 'field';
  };

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const outcome = await patchQuestion(question.key, question.rev ?? 0, {
      answer: draft,
    });
    setSaving(false);
    if (outcome.kind === 'ok') {
      onChange(outcome.question);
      const next = outcome.question.answer ?? '';
      setDraft(next);
      setConflict(null);
      setLoaded(false);
      setMode(next ? 'view' : 'edit');
      setFlash(!!next);
      focusRef.current = next ? 'edit' : 'field';
    } else if (outcome.kind === 'conflict') {
      setConflict({ current: outcome.current, source: 'answer' });
      focusRef.current = 'conflict';
    } else {
      setError(outcome.message);
      focusRef.current = 'field';
    }
  };

  const changeStatus = async (status: QuestionStatus) => {
    if (statusSaving) return;
    setStatusSaving(true);
    setStatusError(null);
    const outcome = await patchQuestion(question.key, question.rev ?? 0, {
      status,
    });
    setStatusSaving(false);
    if (outcome.kind === 'ok') {
      onChange(outcome.question);
      setConflict(null);
    } else if (outcome.kind === 'conflict') {
      setConflict({ current: outcome.current, source: 'status' });
      focusRef.current = 'conflict';
    } else {
      setStatusError(
        outcome.message === NETWORK_ERROR
          ? 'Não foi possível mudar o status. Tente de novo.'
          : outcome.message
      );
    }
  };

  const startEdit = () => {
    setDraft(answer);
    setFlash(false);
    setMode('edit');
    focusRef.current = 'field';
  };

  const discard = () => {
    if (!conflict) return;
    const { current } = conflict;
    setConflict(null);
    setLoaded(false);
    setError(null);
    adopt(current);
  };

  const changeDraft = (value: string) => {
    setConfirmingDiscard(false);
    setDraft(value);
  };

  // Voltar para a resposta salva; com rascunho, pede confirmação antes.
  const cancel = () => {
    if (conflict) {
      discard();
      return;
    }
    if (dirty && !confirmingDiscard) {
      setConfirmingDiscard(true);
      focusRef.current = 'confirm';
      return;
    }
    confirmDiscard();
  };

  const keepEditing = () => {
    setConfirmingDiscard(false);
    focusRef.current = 'field';
  };

  const confirmDiscard = () => {
    setConfirmingDiscard(false);
    setDraft(answer);
    setError(null);
    setLoaded(false);
    setMode('view');
    focusRef.current = 'edit';
  };

  // Mantém o texto digitado e troca a versão de base pela atual.
  const loadNewVersion = () => {
    if (!conflict) return;
    const { current, source } = conflict;
    setConflict(null);
    if (source === 'status') {
      adopt(current);
      return;
    }
    onChange(current);
    setLoaded(true);
    setMode('edit');
    focusRef.current = 'field';
  };

  return {
    mode,
    draft,
    setDraft: changeDraft,
    length,
    confirmingDiscard,
    saving,
    error,
    conflict,
    loaded,
    flash,
    statusSaving,
    statusError,
    over,
    near,
    dirty,
    canSave,
    refs: { fieldRef, editRef, conflictRef, confirmRef },
    save,
    changeStatus,
    startEdit,
    cancel,
    keepEditing,
    confirmDiscard,
    discard,
    loadNewVersion,
  };
};
