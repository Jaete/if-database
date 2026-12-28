'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  DEFAULT_MEDAL_ICON,
  medalDescriptionError,
  medalTitleError,
  type IMedalView,
} from '@/lib/medal';
import { medalRequest } from '@/lib/medalClient';
import { setNavigationGuard } from '@/lib/navigationGuard';

export type TMedalView =
  | { name: 'list' }
  | { name: 'import' }
  | { name: 'edit'; id: string | null; tab: 'medal' | 'holders' };

export interface IMedalDraft {
  title: string;
  description: string;
  icon: string;
}

export type TMedalErrors = Partial<Record<keyof IMedalDraft, string>>;

const draftOf = (medal?: IMedalView): IMedalDraft => ({
  title: medal?.title ?? '',
  description: medal?.description ?? '',
  // The default icon is not an upload: the field starts empty.
  icon: medal && medal.icon !== DEFAULT_MEDAL_ICON ? medal.icon : '',
});

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : 'Não foi possível concluir.';

export function useMedalsManager(initialMedals: IMedalView[]) {
  const [medals, setMedals] = useState(initialMedals);
  const [view, setView] = useState<TMedalView>({ name: 'list' });
  const [draft, setDraft] = useState<IMedalDraft>(draftOf());
  const [errors, setErrors] = useState<TMedalErrors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [query, setQuery] = useState('');
  const [deleting, setDeleting] = useState(false);
  // What to do if the unsaved changes are thrown away.
  const [leaving, setLeaving] = useState<(() => void) | null>(null);

  const current =
    view.name === 'edit' ? medals.find((m) => m.id === view.id) : undefined;
  const base = draftOf(current);
  const dirty =
    view.name === 'edit' &&
    view.tab === 'medal' &&
    (draft.title !== base.title ||
      draft.description !== base.description ||
      draft.icon !== base.icon);

  useEffect(() => {
    if (!dirty) return;
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', onUnload);
    const release = setNavigationGuard((proceed) => setLeaving(() => proceed));
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      release();
    };
  }, [dirty]);

  const go = (next: TMedalView, message = '') => {
    setView(next);
    setNotice(message);
    setFailure('');
    setErrors({});
    window.scrollTo({ top: 0 });
  };

  const guarded = (action: () => void) => {
    if (dirty) setLeaving(() => action);
    else action();
  };

  const open = (id: string | null, tab: 'medal' | 'holders' = 'medal') => {
    setDraft(draftOf(medals.find((m) => m.id === id)));
    go({ name: 'edit', id, tab });
  };

  const back = () => guarded(() => go({ name: 'list' }));

  const showTab = (tab: 'medal' | 'holders') => {
    if (view.name !== 'edit' || view.tab === tab) return;
    guarded(() => {
      setDraft(draftOf(current));
      go({ ...view, tab });
    });
  };

  const change = (field: keyof IMedalDraft, value: string) => {
    setDraft((d) => ({ ...d, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };

  const save = async () => {
    if (view.name !== 'edit' || busy) return;
    // A medal still with the default icon may be saved without sending one.
    const kept =
      current?.icon === DEFAULT_MEDAL_ICON ? DEFAULT_MEDAL_ICON : undefined;
    const icon = draft.icon || kept;
    const found: TMedalErrors = {
      icon: icon ? undefined : 'Envie um ícone.',
      title: medalTitleError(draft.title) ?? undefined,
      description: medalDescriptionError(draft.description) ?? undefined,
    };
    setErrors(found);
    const first = (['icon', 'title', 'description'] as const).find(
      (k) => found[k]
    );
    if (first) {
      document.getElementById(`medal-${first}`)?.focus();
      return;
    }
    setBusy(true);
    setNotice('');
    setFailure('');
    try {
      const { medal } = await medalRequest<{ medal: IMedalView }>(
        current ? `/api/medals/${current.id}` : '/api/medals',
        current ? 'PUT' : 'POST',
        { ...draft, icon }
      );
      setMedals((list) =>
        current
          ? list.map((m) => (m.id === medal.id ? medal : m))
          : [medal, ...list]
      );
      setDraft(draftOf(medal));
      go(
        { name: 'edit', id: medal.id, tab: current ? 'medal' : 'holders' },
        current
          ? 'Medalha salva.'
          : 'Medalha criada. Agora escolha quem recebe.'
      );
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!current) return;
    setBusy(true);
    setNotice('');
    setFailure('');
    try {
      await medalRequest(`/api/medals/${current.id}`, 'DELETE');
      setMedals((list) => list.filter((m) => m.id !== current.id));
      go({ name: 'list' }, `“${current.title}” foi excluída.`);
    } catch (error) {
      setFailure(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  // Stable: the holders panel loads again whenever this changes.
  const setHolders = useCallback(
    (id: string, holders: number) =>
      setMedals((list) =>
        list.map((m) => (m.id === id ? { ...m, holders } : m))
      ),
    []
  );

  return {
    medals,
    setMedals,
    view,
    current,
    draft,
    change,
    errors,
    busy,
    notice,
    setNotice,
    failure,
    query,
    setQuery,
    open,
    back,
    showTab,
    openImport: () => go({ name: 'import' }),
    save,
    remove,
    deleting,
    setDeleting,
    leaving,
    keepEditing: () => setLeaving(null),
    discard: () => {
      setDraft(base);
      leaving?.();
    },
    setHolders,
  };
}
