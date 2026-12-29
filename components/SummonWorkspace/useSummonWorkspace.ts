'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTabs, type ITab } from '@/app/context/TabContext';
import { isDirty } from '@/components/SummonEditForm/draft';
import type { ISummonFormState } from '@/components/SummonEditForm/useSummonEditForm';
import type { ISummon } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ModalHandles from '@/components/Modal/handles';

const CLEAN: ISummonFormState = { dirty: false, saving: false };

const changedTab = (tab: ITab) =>
  !!tab.openedData &&
  isDirty(tab.formData as ISummon, tab.openedData as ISummon);

/** Asks before unsaved work is lost, and holds closing while saving. */
export const useSummonWorkspace = () => {
  const modal = useCssHandles(ModalHandles);
  const { tabs } = useTabs<ISummon>();
  const [form, setForm] = useState(CLEAN);
  /** The closing that waits for an answer. */
  const [discard, setDiscard] = useState<{ close: () => void } | null>(null);

  const onStateChange = useCallback((next: ISummonFormState) => {
    setForm((current) =>
      current.dirty === next.dirty && current.saving === next.saving
        ? current
        : next
    );
  }, []);

  const unsaved = form.dirty || tabs.some((tab) => changedTab(tab));
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  // Leaving the confirmation releases the page scroll, even with the form
  // still open behind it.
  useEffect(() => {
    const open = applyModifiers(modal.overlay, 'visible');
    if (!discard && document.querySelector(`.${open}`)) {
      document.body.style.overflow = 'hidden';
    }
  }, [discard, modal.overlay]);

  const guard = (dirty: boolean, close: () => void) => {
    if (form.saving) return;
    if (dirty) setDiscard({ close });
    else close();
  };

  return {
    onStateChange,
    saving: form.saving,
    asking: !!discard,
    beforeCloseForm: (close: () => void) => guard(form.dirty, close),
    beforeCloseTab: (tab: ITab, close: () => void) =>
      guard(changedTab(tab), close),
    confirm: () => discard?.close(),
    cancel: () => setDiscard(null),
  };
};
