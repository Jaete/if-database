'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import type { IPortalContent } from '@/db/portal/portal';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useThemePreference } from '@/hooks/useThemePreference';
import { validatePortalContent, type IPortalError } from '@/lib/portalValidate';
import type { IPortalState } from '@/services/portal.service';
import { portalCall, type PortalApi } from './api';
import { CONFIRM_SAVE_DRAFT, NOTICE_MS } from './config';
import { labelOfPath } from './labels';
import { useEditors } from './useEditors';
import { useRevisions } from './useRevisions';
import {
  itemIdOfPath,
  normalizePath,
  portalFieldId,
  sameJson,
  setIn,
} from './paths';
import {
  PORTAL_SECTIONS,
  sectionOfPath,
  type IPortalSectionDef,
  type PortalScreenId,
  type PortalSectionId,
} from './sections';

export type PortalAccess = 'ok' | 'anonymous' | 'denied';
export type PortalPhase =
  'ready' | 'loading' | 'error' | 'denied' | 'anonymous';
export type PortalDialog =
  'save' | 'publish' | 'discard' | 'reload' | 'overwrite' | 'diff' | null;
export type PortalView = 'form' | 'preview';
export type PortalStatusKind =
  'published' | 'draft' | 'unsaved' | 'conflict' | 'invalid';

export interface IPortalFieldError {
  /** Dotted path (`quests.1.title`). */
  path: string;
  message: string;
  section: PortalSectionId | null;
  /** "Item 2 · Resumo". */
  label: string;
}

export interface IPortalNotice {
  kind: 'ok' | 'error';
  text: string;
}

interface IParams {
  initialState: IPortalState | null;
  initialIsOwner: boolean;
  access: PortalAccess;
}

type Api = PortalApi;
const call = portalCall;

const isState = (value: unknown): value is IPortalState =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as IPortalState).rev === 'number' &&
  typeof (value as IPortalState).draft === 'object';

/** Sections whose content differs between two versions. */
const changedSections = (a: IPortalContent, b: IPortalContent) =>
  PORTAL_SECTIONS.filter((section) =>
    section.keys.some((key) => !sameJson(a[key], b[key]))
  );

const SPLIT_QUERY = '(min-width: 1360px)';
const MOBILE_QUERY = '(max-width: 749px)';

export const usePortalEditor = ({
  initialState,
  initialIsOwner,
  access,
}: IParams) => {
  const { user } = useAuth();
  const { preference, systemIsDark } = useThemePreference();
  const split = useMediaQuery(SPLIT_QUERY);
  const mobile = useMediaQuery(MOBILE_QUERY);

  const [server, setServer] = useState<IPortalState | null>(initialState);
  const [content, setContent] = useState<IPortalContent | null>(
    initialState?.draft ?? null
  );
  const [isOwner, setIsOwner] = useState(initialIsOwner);
  const [fetchState, setFetchState] = useState<'idle' | 'error' | 'denied'>(
    'idle'
  );
  const [attempt, setAttempt] = useState(0);

  const [screen, setScreen] = useState<PortalScreenId>('topo');
  const [view, setView] = useState<PortalView>('form');
  const [sheet, setSheet] = useState<'nav' | 'more' | null>(null);
  const [dialog, setDialog] = useState<PortalDialog>(null);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
  const [touched, setTouched] = useState<ReadonlySet<string>>(new Set());
  const [showErrors, setShowErrors] = useState(false);
  const [serverErrors, setServerErrors] = useState<IPortalError[]>([]);
  const [conflict, setConflict] = useState<IPortalState | null>(null);
  const [busy, setBusy] = useState<
    'save' | 'publish' | 'discard' | 'restore' | null
  >(null);
  const [historyTick, setHistoryTick] = useState(0);
  const [notice, setNotice] = useState<IPortalNotice | null>(null);

  const [previewKey, setPreviewKey] = useState(0);
  const [previewAt, setPreviewAt] = useState<Date | null>(null);
  const [previewWidth, setPreviewWidth] = useState<1200 | 936 | 400>(1200);

  // What to focus after the next render: the heading of the section, or a field.
  const pendingFocus = useRef<
    { kind: 'heading' } | { kind: 'field'; id: string } | null
  >(null);
  const [focusTick, setFocusTick] = useState(0);

  // ── load (logged in after the page came without data) ─────────────
  const canFetch =
    !server &&
    access !== 'denied' &&
    (access === 'ok' || !!user?.canEditPortal);

  useEffect(() => {
    if (!canFetch) return;
    let cancelled = false;
    call('GET', '/api/portal').then(({ status, data }) => {
      if (cancelled) return;
      if (status === 401 || status === 403) return setFetchState('denied');
      if (status !== 200 || !data || !isState(data.portal)) {
        return setFetchState('error');
      }
      setServer(data.portal);
      setContent(data.portal.draft);
      setIsOwner(data.isOwner === true);
    });
    return () => {
      cancelled = true;
    };
  }, [canFetch, attempt]);

  const retry = () => {
    setFetchState('idle');
    setAttempt((value) => value + 1);
  };

  const phase: PortalPhase =
    server && content
      ? 'ready'
      : access === 'denied' ||
          fetchState === 'denied' ||
          (user && !user.canEditPortal)
        ? 'denied'
        : fetchState === 'error'
          ? 'error'
          : access === 'anonymous' && !user
            ? 'anonymous'
            : 'loading';

  // History and editors are fetched once the panel is ready; the history
  // refetches after every publication and restore.
  const ready = !!server && !!content;
  const history = useRevisions(
    ready,
    (server?.publishedRev ?? 0) + historyTick
  );
  const editors = useEditors(ready && isOwner);

  // ── derived state ─────────────────────────────────────────────────
  const dirty = !!server && !!content && !sameJson(content, server.draft);
  const draftDiffers =
    !!server && !!content && !sameJson(server.draft, server.published);

  const sections = useMemo(() => {
    if (!content || !server) {
      return {
        unsaved: [] as IPortalSectionDef[],
        fromPublished: new Set<PortalSectionId>(),
      };
    }
    return {
      unsaved: changedSections(content, server.draft),
      fromPublished: new Set(
        changedSections(content, server.published).map((s) => s.id)
      ),
    };
  }, [content, server]);

  // Local validation is the same function the server runs, so both agree.
  const errors = useMemo<IPortalFieldError[]>(() => {
    if (!content) return [];
    const local = validatePortalContent(content);
    const all = [...(local.ok ? [] : local.errors), ...serverErrors];
    const seen = new Set<string>();
    return all.flatMap((error) => {
      const path = normalizePath(error.path);
      const key = `${path}|${error.message}`;
      if (seen.has(key)) return [];
      seen.add(key);
      return [
        {
          path,
          message: error.message,
          section: sectionOfPath(path),
          label: path ? labelOfPath(path) : 'Conteúdo',
        },
      ];
    });
  }, [content, serverErrors]);

  const isVisible = useCallback(
    (path: string) => {
      if (showErrors || touched.has(path)) return true;
      // A list-level error (`hero.lines`) shows once one of its lines is
      // touched, and editing the whole list covers its lines.
      for (const mark of touched) {
        if (mark.startsWith(`${path}.`) || path.startsWith(`${mark}.`)) {
          return true;
        }
      }
      return false;
    },
    [showErrors, touched]
  );
  const visibleErrors = useMemo(
    () => errors.filter((error) => isVisible(error.path)),
    [errors, isVisible]
  );

  const errorOf = useCallback(
    (path: string): string | null =>
      visibleErrors.find((error) => error.path === path)?.message ?? null,
    [visibleErrors]
  );
  const errorsInItem = useCallback(
    (listKey: string, index: number) => {
      const prefix = `${listKey}.${index}.`;
      return visibleErrors.filter((error) => error.path.startsWith(prefix))
        .length;
    },
    [visibleErrors]
  );
  const errorsBySection = useMemo(() => {
    const counts = new Map<PortalSectionId, number>();
    for (const error of visibleErrors) {
      if (error.section) {
        counts.set(error.section, (counts.get(error.section) ?? 0) + 1);
      }
    }
    return counts;
  }, [visibleErrors]);

  const status: PortalStatusKind = conflict
    ? 'conflict'
    : showErrors && errors.length > 0
      ? 'invalid'
      : dirty
        ? 'unsaved'
        : draftDiffers
          ? 'draft'
          : 'published';

  const canSave = !busy && !conflict && dirty;
  const canPublish = !busy && !conflict && (dirty || draftDiffers);
  const canDiscard = !busy && (dirty || draftDiffers);

  // ── editing ───────────────────────────────────────────────────────
  const edit = useCallback((path: string, value: unknown) => {
    setContent((prev) => (prev ? setIn(prev, path, value) : prev));
    setTouched((prev) => new Set(prev).add(path));
    setServerErrors((prev) =>
      prev.some((error) => normalizePath(error.path) === path)
        ? prev.filter((error) => normalizePath(error.path) !== path)
        : prev
    );
  }, []);

  const changeList = useCallback(
    <T>(key: keyof IPortalContent, change: (list: T[]) => T[]) => {
      setContent((prev) =>
        prev ? { ...prev, [key]: change([...(prev[key] as T[])]) } : prev
      );
      setServerErrors([]);
    },
    []
  );

  /** Replaces a top-level record (menu dialogs) without marking it touched. */
  const changeRecord = useCallback(
    <T>(
      key: keyof IPortalContent,
      change: (record: Record<string, T>) => Record<string, T>
    ) => {
      setContent((prev) =>
        prev
          ? { ...prev, [key]: change({ ...(prev[key] as Record<string, T>) }) }
          : prev
      );
      setServerErrors([]);
    },
    []
  );

  const toggleItem = useCallback((id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const openItem = useCallback((id: string) => {
    setOpenIds((prev) => new Set(prev).add(id));
  }, []);

  // ── navigation ────────────────────────────────────────────────────
  const requestFocus = (target: NonNullable<typeof pendingFocus.current>) => {
    pendingFocus.current = target;
    setFocusTick((tick) => tick + 1);
  };

  const selectScreen = (next: PortalScreenId) => {
    setScreen(next);
    setView('form');
    setSheet(null);
    requestFocus({ kind: 'heading' });
  };

  const goToError = (error: IPortalFieldError) => {
    if (error.section) setScreen(error.section);
    setView('form');
    setSheet(null);
    setTouched((prev) => new Set(prev).add(error.path));
    const itemId = itemIdOfPath(content, error.path);
    if (itemId) openItem(itemId);
    requestFocus({ kind: 'field', id: portalFieldId(error.path) });
  };

  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const element =
      pending.kind === 'field'
        ? document.getElementById(pending.id)
        : document.getElementById('portal-editor-section-title');
    if (!element) return;
    element.focus({ preventScroll: pending.kind === 'field' });
    if (pending.kind === 'field') {
      element.scrollIntoView({ block: 'center' });
    }
  }, [focusTick]);

  // ── unload warning ────────────────────────────────────────────────
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  // ── toast ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [notice]);

  // ── talking to the server ─────────────────────────────────────────
  const refreshPreview = () => {
    setPreviewKey((key) => key + 1);
    setPreviewAt(new Date());
  };

  /** A state came back from the server: it is the new baseline. */
  const adopt = (state: IPortalState, sent: IPortalContent) => {
    setServer(state);
    // Keep what the user typed meanwhile; otherwise show what was stored.
    setContent((prev) => (prev === sent ? state.draft : prev));
    setServerErrors([]);
    setShowErrors(false);
    setConflict(null);
    refreshPreview();
  };

  const failed = (api: Api, what: string) => {
    if (api.status === 409 && api.data && isState(api.data.current)) {
      setConflict(api.data.current);
      return;
    }
    if (api.status === 400 && Array.isArray(api.data?.errors)) {
      setServerErrors(api.data.errors as IPortalError[]);
      setShowErrors(true);
      return;
    }
    if (api.status === 401 || api.status === 403) {
      setNotice({ kind: 'error', text: 'Você não tem mais acesso ao portal.' });
      return;
    }
    setNotice({
      kind: 'error',
      text: `Não foi possível ${what}. Nada foi perdido: tente de novo.`,
    });
  };

  /** Saves `body` on top of `rev`; returns the new state or null. */
  const putDraft = async (body: IPortalContent, rev: number) => {
    const api = await call('PUT', '/api/portal/draft', { content: body, rev });
    if (api.status === 200 && api.data && isState(api.data.portal)) {
      adopt(api.data.portal, body);
      return api.data.portal;
    }
    failed(api, 'salvar o rascunho');
    return null;
  };

  const runSave = async (overwrite = false) => {
    if (!server || !content || busy) return;
    setBusy('save');
    const saved = await putDraft(
      content,
      overwrite && conflict ? conflict.rev : server.rev
    );
    setBusy(null);
    if (saved) {
      setNotice({
        kind: 'ok',
        text: overwrite
          ? 'Seu rascunho substituiu o da outra pessoa.'
          : 'Rascunho salvo. A home não mudou.',
      });
    }
  };

  const runPublish = async () => {
    if (!server || !content || busy) return;
    setBusy('publish');
    let rev = server.rev;
    // Unsaved edits go in with the publication: save them first.
    if (dirty) {
      const saved = await putDraft(content, rev);
      if (!saved) return setBusy(null);
      rev = saved.rev;
    }
    const api = await call('POST', '/api/portal/publish', { rev });
    setBusy(null);
    if (api.status === 200 && api.data && isState(api.data.portal)) {
      adopt(api.data.portal, content);
      setNotice({
        kind: 'ok',
        text: 'Publicado. A home do fórum já mostra esta versão.',
      });
      return;
    }
    failed(api, 'publicar');
  };

  const runDiscard = async () => {
    if (!server || busy) return;
    setBusy('discard');
    const api = await call('POST', '/api/portal/discard', {
      rev: conflict ? conflict.rev : server.rev,
    });
    setBusy(null);
    if (api.status === 200 && api.data && isState(api.data.portal)) {
      const state = api.data.portal;
      setServer(state);
      setContent(state.draft);
      setTouched(new Set());
      setServerErrors([]);
      setShowErrors(false);
      setConflict(null);
      refreshPreview();
      setNotice({ kind: 'ok', text: 'Rascunho descartado.' });
      return;
    }
    failed(api, 'descartar o rascunho');
  };

  /** Copies an old publication into the draft; nothing goes live. */
  const restoreRevision = async (id: string): Promise<boolean> => {
    if (!server || busy) return false;
    setBusy('restore');
    const api = await call(
      'POST',
      `/api/portal/revisions/${encodeURIComponent(id)}/restore`,
      { rev: conflict ? conflict.rev : server.rev }
    );
    setBusy(null);
    if (api.status === 200 && api.data && isState(api.data.portal)) {
      const state = api.data.portal;
      setServer(state);
      setContent(state.draft);
      setTouched(new Set());
      setOpenIds(new Set());
      setServerErrors([]);
      setShowErrors(false);
      setConflict(null);
      setHistoryTick((tick) => tick + 1);
      refreshPreview();
      setNotice({
        kind: 'ok',
        text: 'Versão restaurada como rascunho. A home não mudou.',
      });
      return true;
    }
    if (api.status === 404 || api.status === 400) {
      setNotice({
        kind: 'error',
        text:
          api.status === 404
            ? 'Essa versão não existe mais no histórico.'
            : 'Essa versão não passa mais na validação e não pode ser restaurada.',
      });
      return false;
    }
    failed(api, 'restaurar a versão');
    return false;
  };

  /** The other person's draft replaces the form. */
  const reloadTheirs = () => {
    if (!conflict) return;
    setServer(conflict);
    setContent(conflict.draft);
    setTouched(new Set());
    setServerErrors([]);
    setShowErrors(false);
    setOpenIds(new Set());
    setConflict(null);
    refreshPreview();
    setNotice({ kind: 'ok', text: 'Formulário com a versão da outra pessoa.' });
  };

  // ── buttons ───────────────────────────────────────────────────────
  /** Opens the error list (and its first link) instead of calling the server. */
  const blockedByErrors = () => {
    if (errors.length === 0) return false;
    setShowErrors(true);
    setDialog(null);
    requestAnimationFrame(() =>
      document.getElementById('portal-validation-first')?.focus()
    );
    return true;
  };

  const requestSave = () => {
    if (!canSave || blockedByErrors()) return;
    if (CONFIRM_SAVE_DRAFT) setDialog('save');
    else void runSave();
  };
  const requestPublish = () => {
    if (!canPublish || blockedByErrors()) return;
    setDialog('publish');
  };
  const requestDiscard = () => {
    if (!canDiscard) return;
    setSheet(null);
    setDialog('discard');
  };

  const confirmDialog = () => {
    if (dialog === 'save') void runSave();
    else if (dialog === 'publish') void runPublish();
    else if (dialog === 'discard') void runDiscard();
    else if (dialog === 'reload') reloadTheirs();
    else if (dialog === 'overwrite') void runSave(true);
  };

  const previewTheme: 'claro' | 'escuro' =
    preference === 'light'
      ? 'claro'
      : preference === 'dark'
        ? 'escuro'
        : systemIsDark
          ? 'escuro'
          : 'claro';

  return {
    phase,
    retry,
    isOwner,
    user,
    server,
    content,
    // layout
    split,
    mobile,
    screen,
    view,
    setView,
    sheet,
    setSheet,
    selectScreen,
    goToError,
    // status
    status,
    dirty,
    draftDiffers,
    unsavedSections: sections.unsaved,
    changedFromPublished: sections.fromPublished,
    busy,
    canSave,
    canPublish,
    canDiscard,
    notice,
    dismissNotice: () => setNotice(null),
    // errors
    errors,
    visibleErrors,
    showErrors,
    errorOf,
    errorsInItem,
    errorsBySection,
    // editing
    edit,
    changeList,
    changeRecord,
    openIds,
    toggleItem,
    openItem,
    history,
    editors,
    restoreRevision,
    // dialogs and actions
    dialog,
    setDialog,
    confirmDialog,
    requestSave,
    requestPublish,
    requestDiscard,
    conflict,
    saveOverConflict: () => void runSave(true),
    // preview
    previewKey,
    previewAt,
    previewWidth,
    setPreviewWidth,
    previewTheme,
    refreshPreview,
  };
};

export type PortalEditorApi = ReturnType<typeof usePortalEditor>;
