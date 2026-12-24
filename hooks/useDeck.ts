'use client';

// The signed-in account's deck: loading, editing with undo and saving.
import { useCallback, useEffect, useMemo, useReducer, useState } from 'react';
import type { TCollection } from '@/lib/cardGame/deck/collection';
import {
  addRefusal,
  diffDecks,
  editorReducer,
  EMPTY_EDITOR,
} from '@/lib/cardGame/deck/editor';
import { validateDeck } from '@/lib/cardGame/deck/validate';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import type { IDeckEntry } from '@/lib/cardGame/types';

export type TDeckStatus = 'loading' | 'ready' | 'error';

/** `error` is pt-BR, ready to show. */
export type TDeckResult =
  | { ok: true }
  | { ok: false; error: string; otherAccount?: boolean };

const URL = '/api/taverna/deck';
const LOAD_ERROR = 'Não foi possível abrir o seu baralho.';
const SAVE_ERROR = 'Não foi possível guardar o baralho.';

interface IServerState {
  status: TDeckStatus;
  collection: TCollection;
  hasSavedDeck: boolean;
  dropped: number;
  /** Account the deck was loaded for. */
  owner: string;
}

const LOADING: IServerState = {
  status: 'loading',
  collection: {},
  hasSavedDeck: false,
  dropped: 0,
  owner: '',
};

export const useDeck = () => {
  const [server, setServer] = useState<IServerState>(LOADING);
  const [editor, dispatch] = useReducer(editorReducer, EMPTY_EDITOR);
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { status, collection, hasSavedDeck, dropped, owner } = server;
  const { saved, deck, past } = editor;

  useEffect(() => {
    const abort = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(URL, {
          cache: 'no-store',
          signal: abort.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const data = await response.json();
        dispatch({ type: 'load', deck: data.deck });
        setServer({
          status: 'ready',
          collection: data.collection,
          hasSavedDeck: data.saved,
          dropped: data.dropped,
          owner: data.owner,
        });
      } catch {
        if (!abort.signal.aborted) {
          setServer({ ...LOADING, status: 'error' });
        }
      }
    };
    void load();
    return () => abort.abort();
  }, [attempt]);

  const reload = useCallback(() => {
    setServer(LOADING);
    setAttempt((value) => value + 1);
  }, []);

  const ctx = useMemo(() => ({ cards: CARDS, collection }), [collection]);
  const validation = useMemo(() => validateDeck(deck, ctx), [deck, ctx]);
  const savedValidation = useMemo(() => validateDeck(saved, ctx), [saved, ctx]);
  const diff = useMemo(() => diffDecks(saved, deck), [saved, deck]);

  const add = useCallback(
    (cardId: string): TDeckResult => {
      const error = addRefusal(deck, cardId, ctx);
      if (error) return { ok: false, error };
      dispatch({ type: 'add', cardId, ctx });
      return { ok: true };
    },
    [deck, ctx]
  );
  const remove = useCallback(
    (cardId: string) => dispatch({ type: 'remove', cardId }),
    []
  );
  const replace = useCallback(
    (next: IDeckEntry[]) => dispatch({ type: 'replace', deck: next }),
    []
  );
  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const discard = useCallback(() => dispatch({ type: 'discard' }), []);

  const save = useCallback(async (): Promise<TDeckResult> => {
    if (status !== 'ready') return { ok: false, error: SAVE_ERROR };
    setSaving(true);
    try {
      const response = await fetch(URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deck, owner }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        return {
          ok: false,
          error: data?.error ?? SAVE_ERROR,
          otherAccount: response.status === 409,
        };
      }
      dispatch({ type: 'saved', deck });
      setServer((current) => ({
        ...current,
        hasSavedDeck: true,
        dropped: 0,
      }));
      return { ok: true };
    } catch {
      return { ok: false, error: SAVE_ERROR };
    } finally {
      setSaving(false);
    }
  }, [status, deck, owner]);

  return {
    status,
    loadError: status === 'error' ? LOAD_ERROR : null,
    reload,
    collection,
    /** Working copy. */
    deck,
    /** What is stored (the house deck when nothing is). */
    saved,
    hasSavedDeck,
    dropped,
    validation,
    savedValidation,
    diff,
    dirty: diff.added + diff.removed > 0,
    canUndo: past.length > 0,
    add,
    remove,
    replace,
    undo,
    discard,
    save,
    saving,
  };
};

export type TDeckHandle = ReturnType<typeof useDeck>;
