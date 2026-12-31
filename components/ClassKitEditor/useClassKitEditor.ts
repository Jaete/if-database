'use client';

import { useCallback, useRef, useState } from 'react';
import {
  archetypeTarget,
  changedFields,
  powerTarget,
  saveFields,
  targetValues,
  type TFormValues,
} from '@/lib/classKitEdits/screen';
import { repertoireOf } from '@/lib/classView/screen';
import type { IClassView } from '@/lib/classView/types';
import type { IScreenEdit } from '../ClassScreen/types';

/** An open form: its target and the values it opened with. */
interface IForm {
  target: string;
  values: TFormValues;
  /** A form opened by a pencil next to what it edits: only these fields. */
  only?: { fields: string[]; name: string };
}

interface IRevert {
  target: string;
  field: string;
}

export function useClassKitEditor(initialView: IClassView) {
  const [view, setView] = useState(initialView);
  const [form, setForm] = useState<IForm | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reverting, setReverting] = useState<IRevert | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [uploads, setUploads] = useState(0);
  const trackUpload = useCallback(
    (active: boolean) => setUploads((count) => count + (active ? 1 : -1)),
    []
  );

  const slug = view.header.slug;
  const url = `/api/classes/${slug}`;
  // The form on screen, for answers that arrive after it was closed.
  const current = useRef<IForm | null>(null);
  // What is already saved of the open form; a retry sends only the rest.
  const saved = useRef<TFormValues>({});

  const show = (next: IForm | null) => {
    current.current = next;
    saved.current = { ...next?.values };
    setForm(next);
    setError('');
    setNotice('');
  };

  const open = (target: string | null, only?: IForm['only']) => {
    const values = target && targetValues(view, target);
    if (target && values) show({ target, values, ...(only ? { only } : {}) });
  };

  /** Returns the server's message, or null when saved. */
  const send = async (body: object): Promise<string | null> => {
    try {
      const res = await fetch(`${url}/kit`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) return data?.error ?? 'Não foi possível salvar.';
      setView(data as IClassView);
      return null;
    } catch {
      return 'Sem conexão. Tente de novo.';
    }
  };

  const submit = async (values: TFormValues) => {
    const opened = current.current;
    if (!opened || busy) return;
    const changes = changedFields(saved.current, values);
    if (!changes.length) return show(null);
    setBusy(true);
    setError('');
    setNotice('');
    const result = await saveFields(changes, ({ field, value }) =>
      send({ action: 'set', target: opened.target, field, value })
    );
    setBusy(false);
    const stillOpen = current.current === opened;
    if (stillOpen) {
      for (const { field, value } of result.saved) saved.current[field] = value;
    }
    if (!result.error) {
      if (stillOpen) show(null);
    } else if (stillOpen) setError(result.error);
    else setNotice(result.error);
  };

  const revert = async () => {
    if (!reverting) return;
    setBusy(true);
    setNotice('');
    const message = await send({ action: 'revert', ...reverting });
    setBusy(false);
    if (message) setNotice(message);
  };

  const removeClass = async () => {
    setBusy(true);
    setNotice('');
    const res = await fetch(url, { method: 'DELETE' }).catch(() => null);
    if (res?.ok) return window.location.assign('/classes');
    const data = await res?.json().catch(() => null);
    setBusy(false);
    setNotice(data?.error ?? 'Não foi possível excluir a classe.');
  };

  /** What the ability form needs beyond the values it opened with. */
  const abilityForm = () => {
    if (!form?.target.startsWith('power:')) return null;
    // Linked spells are not kit powers.
    const items = repertoireOf(view).filter((i) => !i.linked);
    const item = items.find((i) => `power:${i.power.id}` === form.target);
    if (!item) return null;
    return {
      values: form.values,
      from: item.from,
      type: item.power.actionType,
      // A variation may name an ability of the same archetype or of the class.
      powers: items
        .filter(
          (i) =>
            i.power.id !== item.power.id &&
            (!i.archetype || i.archetype.id === item.archetype?.id)
        )
        .map((i) => ({
          id: i.power.id,
          name: i.power.name,
          level: i.level,
        })),
      allNames: new Map(items.map((i) => [i.power.id, i.power.name])),
      stances: view.stances.map(({ id, name }) => ({ id, name })),
    };
  };

  // Adding and removing pieces is not offered here: no such handlers.
  const edit: IScreenEdit = {
    overview: () => open('class'),
    archetype: (index) => open(archetypeTarget(view, index)),
    power: (scope, index) => open(powerTarget(view, scope, index)),
    revert: (target, field) => setReverting({ target, field }),
    fields: (target, fields, name) => open(target, { fields, name }),
  };

  return {
    view,
    edit,
    form,
    ability: abilityForm(),
    closeForm: () => show(null),
    submit,
    error,
    busy,
    notice,
    dismissNotice: () => setNotice(''),
    uploading: uploads > 0,
    trackUpload,
    reverting,
    closeRevert: () => setReverting(null),
    revert,
    deleting,
    askDelete: () => setDeleting(true),
    closeDelete: () => setDeleting(false),
    removeClass,
  };
}
