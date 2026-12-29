'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useSummons } from '@/app/context/SummonsContext';
import type { ISummon, ISummonView } from '@/db/summons/summon';
import type { IInvokerContext } from '@/lib/summon/formula';
import type { ISummonError } from '@/lib/summon/validate';
import {
  errorsOf,
  isDirty,
  parentsOf,
  toDraft,
  undoRemoval,
  type IRemoval,
} from './draft';

export interface ISummonFormState {
  /** Something would be lost by closing. */
  dirty: boolean;
  /** Closing has to wait for the answer of the server. */
  saving: boolean;
}

export interface ISummonFormOptions {
  initial: ISummon;
  opened?: ISummon;
  mode: 'create' | 'edit';
  onClose: () => void;
  onChange?: (draft: ISummon) => void;
  onStateChange?: (state: ISummonFormState) => void;
}

/** What goes along with a draft but is not part of the species. */
interface IKept {
  removals: IRemoval[];
  /** Abilities whose actor still follows the activation. */
  suggested: string[];
  freeClass: boolean | null;
  freeArchetype: boolean | null;
}

// A tab keeps the draft object, so what goes with it survives a tab switch.
const keptWith = new WeakMap<ISummon, IKept>();

const NOTHING_KEPT: IKept = {
  removals: [],
  suggested: [],
  freeClass: null,
  freeArchetype: null,
};

const OFFLINE =
  'Não deu para salvar: o servidor não respondeu. O que você escreveu continua aqui. Tente de novo.';

export const useSummonEditForm = ({
  initial,
  opened,
  mode,
  onClose,
  onChange,
  onStateChange,
}: ISummonFormOptions) => {
  const { summons, create, update } = useSummons();
  const [draft, setDraft] = useState(initial);
  const [baseline] = useState(opened ?? initial);
  const [kept, setKept] = useState(() => keptWith.get(initial) ?? NOTHING_KEPT);
  const [notes, setNotes] = useState<{
    from: 'forms' | 'undo';
    list: string[];
  }>({ from: 'forms', list: [] });
  const [attempted, setAttempted] = useState(false);
  const [refused, setRefused] = useState<ISummonError[] | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploads, setUploads] = useState(0);
  const [openForm, setOpenForm] = useState<string | null>(
    mode === 'create' ? (initial.forms[0]?.id ?? null) : null
  );
  const [openPower, setOpenPower] = useState<string | null>(null);
  const [jump, setJump] = useState<{ path: string } | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const busy = useRef(false);
  const alive = useRef(true);

  const [test, setTest] = useState<IInvokerContext>(() => ({
    level: initial.origin?.unlockLevel ?? 3,
    proficiency: 2,
    mods: { str: 0, dex: 0, con: 0, int: 0, wis: 3, cha: 0 },
    scores: {},
  }));

  const live = useMemo(
    () => (attempted ? errorsOf(draft) : []),
    [attempted, draft]
  );
  const errors = refused ?? live;
  const byPath = useMemo(
    () => new Map(errors.map((e) => [e.path, e.message])),
    [errors]
  );

  // Kept in the tab, so that closing the modal is the only way to lose it.
  const synced = useRef(initial);
  useEffect(() => {
    if (draft === synced.current) return;
    synced.current = draft;
    onChange?.(draft);
  }, [draft, onChange]);

  useEffect(() => {
    keptWith.set(draft, kept);
  }, [draft, kept]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const changed = useMemo(() => isDirty(draft, baseline), [draft, baseline]);
  const dirty = changed || uploads > 0;
  useEffect(() => {
    onStateChange?.({ dirty, saving });
  }, [dirty, saving, onStateChange]);
  useEffect(
    () => () => onStateChange?.({ dirty: false, saving: false }),
    [onStateChange]
  );

  const keep = (part: Partial<IKept>) =>
    setKept((current) => ({ ...current, ...part }));

  const change = (next: (current: ISummon) => ISummon) => {
    setDraft(next);
    setRefused(null);
    setMessage('');
  };

  /** Opens whatever holds the field; the effect below then finds it. */
  const goTo = (path: string) => {
    const [, root, index] = /^(forms|powers)\[(\d+)\]/.exec(path) ?? [];
    if (root === 'forms') setOpenForm(draft.forms[Number(index)]?.id ?? null);
    if (root === 'powers') {
      setOpenPower(draft.powers[Number(index)]?.id ?? null);
    }
    setJump({ path });
  };

  useEffect(() => {
    if (!jump) return;
    const form = formRef.current;
    if (!form) return;
    for (const path of parentsOf(jump.path)) {
      const found = form.querySelector<HTMLElement>(
        `[data-path="${CSS.escape(path)}"]`
      );
      if (!found) continue;
      const field =
        found.querySelector<HTMLElement>('input, textarea, select') ??
        found.querySelector<HTMLElement>('button');
      found.scrollIntoView({ block: 'center' });
      field?.focus({ preventScroll: true });
      return;
    }
  }, [jump]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy.current || uploads > 0) return;
    setMessage('');
    setRefused(null);
    const found = errorsOf(draft);
    setAttempted(true);
    if (found.length) {
      goTo(found[0].path);
      return;
    }

    busy.current = true;
    setSaving(true);
    try {
      const body = toDraft(draft) as ISummonView;
      await (mode === 'create' ? create(body) : update(body));
      // A form that already left must not close whatever took its place.
      if (alive.current) onClose();
    } catch (error) {
      if (!alive.current) return;
      const sent = (error as { errors?: ISummonError[] }).errors;
      if (sent?.length) {
        setRefused(sent);
        goTo(sent[0].path);
      } else {
        // `fetch` itself throws a TypeError when nothing answers.
        setMessage(
          error instanceof Error && !(error instanceof TypeError)
            ? error.message
            : OFFLINE
        );
      }
    } finally {
      busy.current = false;
      if (alive.current) setSaving(false);
    }
  };

  return {
    formRef,
    draft,
    change,
    errors,
    byPath,
    message,
    saving,
    uploading: uploads > 0,
    onUploading: (uploading: boolean) =>
      setUploads((n) => n + (uploading ? 1 : -1)),
    openForm,
    setOpenForm,
    openPower,
    setOpenPower,
    notes,
    setNotes,
    // Read from the list, so it never enters the draft.
    formUsage:
      mode === 'edit'
        ? summons.find((s) => s.slug === initial.slug)?.formUsage
        : undefined,
    removals: kept.removals,
    addRemoval: (removal: IRemoval) =>
      setKept((current) => ({
        ...current,
        removals: [...current.removals, removal],
      })),
    undo: () => {
      const last = kept.removals[kept.removals.length - 1];
      if (!last) return;
      const undone = undoRemoval(draft, last);
      keep({ removals: kept.removals.slice(0, -1) });
      setNotes({ from: 'undo', list: undone.notes });
      change(() => undone.draft);
    },
    suggested: kept.suggested,
    setSuggested: (suggested: string[]) => keep({ suggested }),
    freeClass: kept.freeClass,
    setFreeClass: (freeClass: boolean | null) => keep({ freeClass }),
    freeArchetype: kept.freeArchetype,
    setFreeArchetype: (freeArchetype: boolean | null) =>
      keep({ freeArchetype }),
    test,
    setTest,
    goTo,
    submit,
  };
};
