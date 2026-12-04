'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/app/context/AuthContext';
import type {
  IPortalContent,
  IPortalRow,
  PortalBlockType,
} from '@/db/portal/portal';
import { useMediaQuery } from '@/hooks/useMediaQuery';
import { useThemePreference } from '@/hooks/useThemePreference';
import {
  PORTAL_JSON_KB,
  PORTAL_JSON_MAX,
  measurePortalJson,
  portalJsonKb,
} from '@/lib/portalLimits';
import { validatePortalContent, type IPortalError } from '@/lib/portalValidate';
import type { IPortalState } from '@/services/portal.service';
import { portalCall, type PortalApi } from './api';
import { CONFIRM_SAVE_DRAFT, NOTICE_MS, UNDO_NOTICE_MS } from './config';
import { changedScreens, labelOfPath, type IChangedScreens } from './labels';
import * as rowOps from './rows';
import { useEditors } from './useEditors';
import { useRevisions } from './useRevisions';
import {
  getIn,
  itemIdOfPath,
  normalizePath,
  portalFieldId,
  sameJson,
  setIn,
} from './paths';
import {
  blockIdOfScreen,
  blockNames,
  sectionOfPath,
  type PortalScreenId,
} from './sections';

export type { PortalScreenId } from './sections';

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
  section: PortalScreenId | null;
  /** "Item 2 · Resumo". */
  label: string;
}

export interface IPortalNotice {
  kind: 'ok' | 'error';
  text: string;
  /** Rows before a removal: the toast offers "Desfazer" while it is on screen. */
  undoRows?: IPortalRow[];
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

const NO_CHANGES: IChangedScreens = {
  ids: new Set(),
  names: [],
  orderChanged: false,
};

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

  const [screenState, setScreen] = useState<PortalScreenId>('topo');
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
  // Mirror of `content`, updated synchronously by structural operations.
  const latest = useRef<IPortalContent | null>(content);
  useEffect(() => {
    latest.current = content;
  }, [content]);

  // A block screen whose block is gone (removed, or replaced by a restore)
  // falls back to the top section instead of showing nothing.
  const screen: PortalScreenId = (() => {
    const id = blockIdOfScreen(screenState);
    if (id === null) return screenState;
    return content && rowOps.locate(content.rows, id) ? screenState : 'topo';
  })();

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

  // By block id, plus a signal for a changed order of the home.
  const changes = useMemo(() => {
    if (!content || !server) {
      return { unsaved: NO_CHANGES, fromPublished: NO_CHANGES };
    }
    return {
      unsaved: changedScreens(content, server.draft),
      fromPublished: changedScreens(content, server.published),
    };
  }, [content, server]);

  // Size of the JSON the server would store (limit: PORTAL_JSON_MAX).
  const size = useMemo(() => {
    const bytes = content ? (measurePortalJson(content) ?? 0) : 0;
    const ratio = bytes / PORTAL_JSON_MAX;
    return {
      bytes,
      kb: portalJsonKb(bytes),
      maxKb: PORTAL_JSON_KB,
      ratio,
      /** Worth showing in the publish bar: above 75% of the limit. */
      warn: ratio > 0.75,
      over: bytes > PORTAL_JSON_MAX,
    };
  }, [content]);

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
          section: sectionOfPath(path, content),
          label: path ? labelOfPath(path, content) : 'Conteúdo',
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
    const counts = new Map<PortalScreenId, number>();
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

  /** Replaces the list at `path` (`nav`, `rows.1.blocks.0.items`...). */
  const changeListAt = useCallback(
    <T>(path: string, change: (list: T[]) => T[]) => {
      setContent((prev) =>
        prev
          ? setIn(prev, path, change([...((getIn(prev, path) as T[]) ?? [])]))
          : prev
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

  // ── structure of the home (rows and blocks) ───────────────────────
  /**
   * Applies a rows operation to the LATEST content (`latest`, updated
   * synchronously), so two structural operations in the same tick both land.
   * Remaps the touched paths by block id and drops the server errors, whose
   * indexes no longer match. Any structural change also drops the "Desfazer"
   * toast (it would restore a stale layout); `announceRemoval` re-arms it after.
   * Returns the rows before the change, or null when nothing changed.
   */
  const applyRows = (
    op: (rows: IPortalRow[]) => IPortalRow[]
  ): IPortalRow[] | null => {
    const current = latest.current;
    if (!current) return null;
    const before = current.rows;
    const next = op(before);
    if (next === before) return null;
    latest.current = { ...current, rows: next };
    setContent((prev) => (prev ? { ...prev, rows: next } : prev));
    setTouched((prev) => new Set(rowOps.remapPaths(prev, before, next)));
    setServerErrors([]);
    setNotice((prev) => (prev?.undoRows ? null : prev));
    return before;
  };

  /** A toast that keeps the rows before a removal and offers "Desfazer". */
  const announceRemoval = (text: string, before: IPortalRow[]) =>
    setNotice({ kind: 'ok', text, undoRows: before });

  const addRow = (kind: rowOps.RowKind, at?: number) =>
    applyRows((rows) => rowOps.addRow(rows, kind, at)) !== null;

  const removeRow = (id: string) => {
    const before = latest.current?.rows;
    if (!before) return;
    const index = before.findIndex((row) => row.id === id);
    if (!applyRows((rows) => rowOps.removeRow(rows, id))) return;
    announceRemoval(`Linha ${index + 1} removida.`, before);
  };

  const moveRow = (id: string, to: number) =>
    applyRows((rows) => rowOps.moveRow(rows, id, to)) !== null;

  /**
   * single <-> pair. A pair with two blocks cannot become single: the notice
   * says to split it (`splitRow`) instead of losing a block.
   */
  const setRowKind = (id: string, kind: rowOps.RowKind) => {
    const rows = latest.current?.rows;
    if (!rows) return false;
    if (applyRows((r) => rowOps.setRowKind(r, id, kind)) !== null) return true;
    const row = rows.find((r) => r.id === id);
    if (row && row.kind !== kind) {
      setNotice({
        kind: 'error',
        text: 'Essa linha tem dois blocos. Use “Separar em duas linhas”.',
      });
    }
    return false;
  };

  const splitRow = (id: string) =>
    applyRows((rows) => rowOps.splitRow(rows, id)) !== null;
  const swapSides = (id: string) =>
    applyRows((rows) => rowOps.swapSides(rows, id)) !== null;

  /** A new block of `type`; without `target` it goes in a new row at the end. */
  const addBlock = (
    type: PortalBlockType,
    target?: rowOps.PlaceTarget
  ): string | null => {
    const current = latest.current;
    if (!current) return null;
    const id = rowOps.nextBlockId(type, rowOps.takenIds(current));
    const block = rowOps.makeBlank(type, id);
    const done = applyRows((rows) =>
      rowOps.placeBlock(
        rows,
        { block },
        target ?? { kind: 'gap', index: rows.length }
      )
    );
    return done ? id : null;
  };

  /** Moves (or swaps, or pairs) a block already on the home. */
  const placeBlock = (blockId: string, target: rowOps.PlaceTarget) =>
    applyRows((rows) => rowOps.placeBlock(rows, { blockId }, target)) !== null;

  const nudgeBlock = (blockId: string, delta: -1 | 1) =>
    applyRows((rows) => rowOps.nudgeBlock(rows, blockId, delta)) !== null;

  /** Takes a block off the home; the toast offers "Desfazer". */
  const removeBlock = (blockId: string) => {
    const current = latest.current;
    if (!current) return;
    const name = blockNames(current).get(blockId) ?? 'Bloco';
    let next: IPortalRow[] = current.rows;
    const before = applyRows((rows) => {
      next = rowOps.removeBlock(rows, blockId);
      return next;
    });
    if (!before) return;
    announceRemoval(
      next.length < before.length
        ? `${name} removido. A linha ficou vazia e também saiu.`
        : `${name} removido.`,
      before
    );
  };

  /**
   * "Desfazer" of the toast: puts back only what the removal took (the toast is
   * dropped by any other structural change, so the layout is the one right
   * after the removal), keeping the text typed meanwhile.
   */
  const undo = () => {
    const snapshot = notice?.undoRows;
    if (!snapshot) return;
    setNotice(null);
    applyRows((rows) => rowOps.restoreSnapshot(snapshot, rows));
  };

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
    const timer = window.setTimeout(
      () => setNotice(null),
      notice.undoRows ? UNDO_NOTICE_MS : NOTICE_MS
    );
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
    unsavedSections: changes.unsaved.names,
    unsavedScreens: changes.unsaved.ids,
    changedFromPublished: changes.fromPublished.ids,
    changedFromPublishedNames: changes.fromPublished.names,
    /** The arrangement of the home differs from the draft / the published. */
    orderChanged: changes.unsaved.orderChanged,
    orderChangedFromPublished: changes.fromPublished.orderChanged,
    size,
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
    changeListAt,
    changeRecord,
    // home structure
    addRow,
    removeRow,
    moveRow,
    setRowKind,
    splitRow,
    swapSides,
    addBlock,
    placeBlock,
    moveBlock: placeBlock,
    nudgeBlock,
    removeBlock,
    undo,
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
