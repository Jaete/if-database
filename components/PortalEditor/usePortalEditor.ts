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
import { createFormStash } from '@/lib/formSchema/change';
import { portalCall, type PortalApi } from './api';
import { CONFIRM_SAVE_DRAFT, NOTICE_MS, UNDO_NOTICE_MS } from './config';
import { changedScreens, labelOfPath, type IChangedScreens } from './labels';
import { asAutoBlock, isFeedBlock, syncAutoSymbol } from './feedSource';
import * as rowOps from './rows';
import { scrollToSection, sectionTitleDomId } from './sectionDom';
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
  blockScreen,
  sectionOfPath,
  type PortalScreenId,
} from './sections';

export type { PortalScreenId } from './sections';

export type PortalAccess = 'ok' | 'anonymous' | 'denied';
export type PortalPhase =
  'ready' | 'loading' | 'error' | 'denied' | 'anonymous';
export type PortalDialog =
  'save' | 'publish' | 'discard' | 'reload' | 'overwrite' | 'diff' | null;
/** "Editar" shows the cards of the screen; "Prévia" shows the home. */
export type PortalView = 'form' | 'preview';

/** The drawer (right column): one item of a list block. */
export interface IPortalDrawer {
  blockId: string;
  itemId: string;
}

/** A block removal waiting for confirmation: other places link to it. */
export interface IPortalRemoval {
  /** A block removal; a row removal has `rowId` instead. */
  blockId: string | null;
  rowId?: string;
  name: string;
  links: number;
}

type FocusTarget =
  | { kind: 'heading' }
  /** Scrolls to a section of the stack and focuses its title. */
  | { kind: 'section'; id: string }
  | { kind: 'field'; id: string }
  | { kind: 'selector'; selector: string };

/** Where the main area is: the stack of sections, or one of two pages. */
export type PortalPage = 'stack' | 'historico' | 'editores';

const FLASH_MS = 1800;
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
  /** Id of the block a duplication just created: "Desfazer" removes it. */
  undoDuplicate?: string;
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

const MOBILE_QUERY = '(max-width: 749px)';

export const usePortalEditor = ({
  initialState,
  initialIsOwner,
  access,
}: IParams) => {
  const { user } = useAuth();
  const { preference, systemIsDark } = useThemePreference();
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

  const [page, setPage] = useState<PortalPage>('stack');
  // The section nearest the top of the stack: the highlighted tree item.
  const [activeState, setActive] = useState<PortalScreenId>('topo');
  // The section just scrolled to, highlighted for a moment.
  const [flash, setFlash] = useState<string | null>(null);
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
  const [drawerState, setDrawerState] = useState<IPortalDrawer | null>(null);
  const [removal, setRemoval] = useState<IPortalRemoval | null>(null);
  // Spoken by the live region: moves of rows and blocks.
  const [announcement, setAnnouncement] = useState('');
  // Values of fields a condition hid (the other variant of a block, say); they
  // come back with the variant, for as long as this session lasts.
  const [formStash] = useState(createFormStash);
  const [autosavedAt, setAutosavedAt] = useState<Date | null>(null);
  // A structural change or a closed drawer asks for an automatic save; the
  // effect below runs it once the new content has rendered.
  const autosaveWanted = useRef(false);
  const [autosaveTick, setAutosaveTick] = useState(0);
  // Rev of a conflict found by checking the server when the tab came back.
  const [staleRev, setStaleRev] = useState<number | null>(null);
  // Mirror of `content`, updated synchronously by structural operations.
  const latest = useRef<IPortalContent | null>(content);
  useEffect(() => {
    latest.current = content;
  }, [content]);

  // The highlighted item: the open page, or the active section of the stack. An
  // active block that is gone (removed, or replaced by a restore) falls back to
  // the top section.
  const screen: PortalScreenId = (() => {
    if (page !== 'stack') return page;
    const id = blockIdOfScreen(activeState);
    if (id === null) return activeState;
    return content && rowOps.locate(content.rows, id) ? activeState : 'topo';
  })();

  // The drawer only exists for a block that is still on the home.
  const drawer =
    drawerState && content && rowOps.locate(content.rows, drawerState.blockId)
      ? drawerState
      : null;

  const [previewKey, setPreviewKey] = useState(0);
  const [previewAt, setPreviewAt] = useState<Date | null>(null);
  const [previewWidth, setPreviewWidth] = useState<1200 | 936 | 400>(1200);

  // What to focus after the next render: the heading of the section, or a field.
  const pendingFocus = useRef<FocusTarget | null>(null);
  const pendingScroll = useRef<string | null>(null);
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
  /** Errors at `prefix` or below it (a folded field opens when it has any). */
  const errorsUnder = useCallback(
    (prefix: string) =>
      visibleErrors.filter(
        (error) => error.path === prefix || error.path.startsWith(`${prefix}.`)
      ).length,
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
    setContent((prev) =>
      prev ? syncAutoSymbol(setIn(prev, path, value), path) : prev
    );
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
  /** Asks for an automatic save once the next render has the new content. */
  const requestAutosave = () => {
    autosaveWanted.current = true;
    setAutosaveTick((tick) => tick + 1);
  };

  /** " O outro bloco da dupla agora está em linha única." when a pair broke up. */
  const brokenPairNote = (
    before: readonly IPortalRow[],
    after: readonly IPortalRow[]
  ): string => {
    const broke = before.some(
      (row) =>
        row.kind === 'pair' &&
        row.blocks.filter((b) => b !== null).length === 2 &&
        after.some((r) => r.id === row.id && r.kind === 'single')
    );
    return broke ? ' O outro bloco da dupla agora está em linha única.' : '';
  };

  /** "Notícias agora na linha 2, à direita." */
  const placeText = (blockId: string): string => {
    const current = latest.current;
    const at = current && rowOps.locate(current.rows, blockId);
    if (!current || !at) return '';
    const name = blockNames(current).get(blockId) ?? 'Bloco';
    const row = current.rows[at.row];
    const side =
      row.kind === 'pair'
        ? at.side === 0
          ? ', à esquerda'
          : ', à direita'
        : '';
    return `${name} agora na linha ${at.row + 1}${side}.`;
  };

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
    setNotice((prev) => (prev?.undoRows || prev?.undoDuplicate ? null : prev));
    requestAutosave();
    return before;
  };

  /** A toast that keeps the rows before a removal and offers "Desfazer". */
  const announceRemoval = (text: string, before: IPortalRow[]) =>
    setNotice({ kind: 'ok', text, undoRows: before });

  const addRow = (kind: rowOps.RowKind, at?: number) => {
    const done = applyRows((rows) => rowOps.addRow(rows, kind, at)) !== null;
    if (done)
      announce(kind === 'pair' ? 'Nova linha dupla.' : 'Nova linha única.');
    return done;
  };

  const removeRow = (id: string): boolean => {
    const before = latest.current?.rows;
    if (!before) return false;
    const index = before.findIndex((row) => row.id === id);
    if (!applyRows((rows) => rowOps.removeRow(rows, id))) return false;
    announceRemoval(`Linha ${index + 1} removida.`, before);
    return true;
  };

  const moveRow = (id: string, to: number) => {
    const done = applyRows((rows) => rowOps.moveRow(rows, id, to)) !== null;
    if (done) {
      const index =
        latest.current?.rows.findIndex((row) => row.id === id) ?? -1;
      announce(`Linha movida para a posição ${index + 1}.`);
    }
    return done;
  };

  /**
   * single <-> pair. A pair with two blocks cannot become single: the notice
   * says to split it (`splitRow`) instead of losing a block.
   */
  const setRowKind = (id: string, kind: rowOps.RowKind) => {
    const rows = latest.current?.rows;
    if (!rows) return false;
    if (applyRows((r) => rowOps.setRowKind(r, id, kind)) !== null) {
      announce(
        kind === 'pair'
          ? 'Linha transformada em dupla.'
          : 'Linha transformada em única.'
      );
      return true;
    }
    const row = rows.find((r) => r.id === id);
    if (row && row.kind !== kind) {
      setNotice({
        kind: 'error',
        text: 'Essa linha tem dois blocos. Use “Separar em duas linhas”.',
      });
    }
    return false;
  };

  const splitRow = (id: string) => {
    const done = applyRows((rows) => rowOps.splitRow(rows, id)) !== null;
    if (done) announce('Dupla separada em duas linhas.');
    return done;
  };
  const swapSides = (id: string) => {
    const done = applyRows((rows) => rowOps.swapSides(rows, id)) !== null;
    if (done) announce('Lados da dupla trocados.');
    return done;
  };

  /** A new block of `type`; without `target` it goes in a new row at the end. */
  const addBlock = (
    type: PortalBlockType,
    target?: rowOps.PlaceTarget,
    origin: 'manual' | 'auto' = 'manual'
  ): string | null => {
    const current = latest.current;
    if (!current) return null;
    const id = rowOps.nextBlockId(type, rowOps.takenIds(current));
    const blank = rowOps.makeBlank(type, id);
    const block =
      origin === 'auto' && isFeedBlock(blank) ? asAutoBlock(blank) : blank;
    const done = applyRows((rows) =>
      rowOps.placeBlock(
        rows,
        { block },
        target ?? { kind: 'gap', index: rows.length }
      )
    );
    if (done) announce(placeText(id));
    return done ? id : null;
  };

  /** A copy of a block in a new row right below it; the toast offers "Desfazer". */
  const duplicateBlock = (blockId: string): string | null => {
    const current = latest.current;
    const at = current && rowOps.locate(current.rows, blockId);
    const block = current && rowOps.blockById(current.rows, blockId);
    if (!current || !at || !block) return null;
    const copy = rowOps.cloneBlock(block, rowOps.takenIds(current));
    const name = blockNames(current).get(blockId) ?? 'Bloco';
    const done = applyRows((rows) =>
      rowOps.placeBlock(
        rows,
        { block: copy },
        { kind: 'gap', index: at.row + 1 }
      )
    );
    if (!done) return null;
    // After `applyRows`, which drops the toast of an earlier undo.
    setNotice({
      kind: 'ok',
      text: `${name} duplicado na linha ${at.row + 2}.`,
      undoDuplicate: copy.id,
    });
    setPage('stack');
    setActive(blockScreen(copy.id));
    requestFocus({ kind: 'section', id: blockScreen(copy.id) });
    return copy.id;
  };

  /** Moves (or swaps, or pairs) a block already on the home. */
  const placeBlock = (blockId: string, target: rowOps.PlaceTarget) => {
    const before = applyRows((rows) =>
      rowOps.placeBlock(rows, { blockId }, target)
    );
    if (before && latest.current) {
      announce(
        placeText(blockId) + brokenPairNote(before, latest.current.rows)
      );
    }
    return before !== null;
  };

  const nudgeBlock = (blockId: string, delta: -1 | 1) => {
    const before = applyRows((rows) => rowOps.nudgeBlock(rows, blockId, delta));
    if (before && latest.current) {
      announce(
        placeText(blockId) + brokenPairNote(before, latest.current.rows)
      );
    }
    return before !== null;
  };

  // The live region speaks only when its text changes: an identical message in
  // a row gets an invisible suffix that alternates.
  const announceFlip = useRef(false);
  const announce = (text: string) => {
    announceFlip.current = !announceFlip.current;
    setAnnouncement(announceFlip.current ? `${text}\u200b` : text);
  };

  /**
   * "Remover" of a block: removes at once (the toast offers "Desfazer"), unless
   * other places link to it: then it waits for a confirmation with the count.
   */
  const requestRemoveBlock = (blockId: string): boolean => {
    const current = latest.current;
    if (!current) return false;
    const links = rowOps.countLinksTo(current, blockId);
    if (links === 0) return removeBlock(blockId);
    setRemoval({
      blockId,
      name: blockNames(current).get(blockId) ?? 'Bloco',
      links,
    });
    return false;
  };
  /**
   * "Remover linha": goes through the same link check as `requestRemoveBlock`,
   * counting the links to every block the row holds.
   */
  const requestRemoveRow = (rowId: string): boolean => {
    const current = latest.current;
    const index = current ? current.rows.findIndex((r) => r.id === rowId) : -1;
    if (!current || index < 0) return false;
    const names = blockNames(current);
    const filled = current.rows[index].blocks.filter((b) => b !== null);
    const links = rowOps.findLinksToRow(current, rowId).length;
    if (links === 0) return removeRow(rowId);
    setRemoval({
      blockId: null,
      rowId,
      name:
        filled.length === 1
          ? (names.get(filled[0].id) ?? 'Bloco')
          : `linha ${index + 1}`,
      links,
    });
    return false;
  };
  const confirmRemoval = () => {
    if (removal?.rowId) removeRow(removal.rowId);
    else if (removal?.blockId) removeBlock(removal.blockId);
    setRemoval(null);
  };

  /** Takes a block off the home; the toast offers "Desfazer". */
  const removeBlock = (blockId: string): boolean => {
    const current = latest.current;
    if (!current) return false;
    const name = blockNames(current).get(blockId) ?? 'Bloco';
    let next: IPortalRow[] = current.rows;
    const before = applyRows((rows) => {
      next = rowOps.removeBlock(rows, blockId);
      return next;
    });
    if (!before) return false;
    announceRemoval(
      next.length < before.length
        ? `${name} removido. A linha ficou vazia e também saiu.`
        : `${name} removido.${brokenPairNote(before, next)}`,
      before
    );
    return true;
  };

  /**
   * "Desfazer" of the toast: puts back only what the removal took (the toast is
   * dropped by any other structural change, so the layout is the one right
   * after the removal), keeping the text typed meanwhile.
   */
  const undo = () => {
    const copy = notice?.undoDuplicate;
    if (copy) {
      setNotice(null);
      applyRows((rows) => rowOps.removeBlock(rows, copy));
      return;
    }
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
  // `scrollTo`: a section to bring into view before the focus (an error inside
  // a block, whose field is in the drawer).
  const requestFocus = (
    target: FocusTarget,
    scrollTo: string | null = null
  ) => {
    pendingFocus.current = target;
    pendingScroll.current = scrollTo;
    setFocusTick((tick) => tick + 1);
  };

  /**
   * Goes to a section of the stack (scroll, focus on its title, highlight) or
   * opens one of the two pages, which replace the stack and close the drawer.
   */
  const selectScreen = (next: PortalScreenId) => {
    setView('form');
    setSheet(null);
    if (next === 'historico' || next === 'editores') {
      if (drawerState) {
        setDrawerState(null);
        requestAutosave();
      }
      setPage(next);
      requestFocus({ kind: 'heading' });
      return;
    }
    setPage('stack');
    setActive(next);
    requestFocus({ kind: 'section', id: next });
  };

  /** Opens the drawer on one item of a list block. */
  const openDrawer = (blockId: string, itemId: string) => {
    setPage('stack');
    setActive(blockScreen(blockId));
    setDrawerState({ blockId, itemId });
    setSheet(null);
    requestFocus({ kind: 'selector', selector: '#portal-drawer-title' });
  };

  /** Closes the drawer, saves what changed and puts the focus back on the card. */
  const closeDrawer = () => {
    const closing = drawerState;
    if (!closing) return;
    setDrawerState(null);
    requestAutosave();
    requestFocus({
      kind: 'selector',
      selector: `[data-card="${closing.itemId}"]`,
    });
  };

  /** Previous / next item of the block shown in the drawer. */
  const stepDrawer = (delta: -1 | 1) => {
    const current = latest.current;
    if (!drawer || !current) return;
    const block = rowOps.blockById(current.rows, drawer.blockId);
    if (!block || block.type === 'map' || block.type === 'online') return;
    const items = block.items as { id: string }[];
    const at = items.findIndex((item) => item.id === drawer.itemId);
    const next = items[at + delta];
    if (!next) return;
    setDrawerState({ blockId: drawer.blockId, itemId: next.id });
  };

  const goToError = (error: IPortalFieldError) => {
    const itemId = itemIdOfPath(content, error.path);
    const blockId = error.section ? blockIdOfScreen(error.section) : null;
    setPage('stack');
    if (error.section) setActive(error.section);
    // An error inside an item of a block is fixed in the drawer; the other
    // fields of a block are in its card.
    if (blockId !== null && itemId !== null) {
      setDrawerState({ blockId, itemId });
    } else if (drawerState) {
      setDrawerState(null);
    }
    // Leaving a drawer saves what it changed, as closing it does.
    if (drawerState) requestAutosave();
    setView('form');
    setSheet(null);
    setTouched((prev) => new Set(prev).add(error.path));
    if (itemId && blockId === null) openItem(itemId);
    requestFocus(
      { kind: 'field', id: portalFieldId(error.path) },
      error.section
    );
  };

  useEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const scrollTo = pendingScroll.current;
    pendingScroll.current = null;

    // Waits a frame so a closing sheet has released the page scroll.
    const reveal = (id: string, behavior?: ScrollBehavior) =>
      requestAnimationFrame(() => {
        if (scrollToSection(id, behavior)) setFlash(id);
      });

    if (pending.kind === 'section') {
      reveal(pending.id);
      document
        .getElementById(sectionTitleDomId(pending.id))
        ?.focus({ preventScroll: true });
      return;
    }
    const field =
      pending.kind === 'field' ? document.getElementById(pending.id) : null;
    if (scrollTo) {
      // With a field to focus the scroll is instant: the field scrolls next.
      reveal(scrollTo, field ? 'auto' : undefined);
    }
    const element =
      pending.kind === 'field'
        ? (field ??
          (scrollTo
            ? document.getElementById(sectionTitleDomId(scrollTo))
            : null))
        : pending.kind === 'selector'
          ? (document.querySelector<HTMLElement>(pending.selector) ??
            document.getElementById('portal-editor-section-title'))
          : document.getElementById('portal-editor-section-title');
    if (!element) return;
    element.focus({ preventScroll: pending.kind === 'field' });
    if (field) {
      for (
        let node: HTMLElement | null = field;
        node;
        node = node.parentElement
      ) {
        if (node instanceof HTMLDetailsElement) node.open = true;
      }
      field.scrollIntoView({ block: 'center' });
    }
  }, [focusTick]);

  // The highlight of a section fades after a moment.
  useEffect(() => {
    if (!flash) return;
    const timer = window.setTimeout(() => setFlash(null), FLASH_MS);
    return () => window.clearTimeout(timer);
  }, [flash]);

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
      notice.undoRows || notice.undoDuplicate ? UNDO_NOTICE_MS : NOTICE_MS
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
  };

  // An automatic save that fails must not take the "Desfazer" toast away.
  const failed = (api: Api, what: string, silent = false) => {
    const tell = (notice: IPortalNotice) =>
      setNotice((prev) =>
        silent && (prev?.undoRows || prev?.undoDuplicate) ? prev : notice
      );
    if (api.status === 409 && api.data && isState(api.data.current)) {
      setConflict(api.data.current);
      return;
    }
    if (api.status === 400 && Array.isArray(api.data?.errors)) {
      setServerErrors(api.data.errors as IPortalError[]);
      // Only an explicit action opens the list; an autosave stays quiet.
      if (!silent) setShowErrors(true);
      return;
    }
    if (api.status === 401 || api.status === 403) {
      tell({ kind: 'error', text: 'Você não tem mais acesso ao portal.' });
      return;
    }
    tell({
      kind: 'error',
      text: `Não foi possível ${what}. Nada foi perdido: tente de novo.`,
    });
  };

  /** Saves `body` on top of `rev`; returns the new state or null. */
  const putDraft = async (
    body: IPortalContent,
    rev: number,
    silent = false
  ) => {
    const api = await call('PUT', '/api/portal/draft', { content: body, rev });
    if (api.status === 200 && api.data && isState(api.data.portal)) {
      adopt(api.data.portal, body);
      return api.data.portal;
    }
    failed(api, 'salvar o rascunho', silent);
    return null;
  };

  const runSave = async (overwrite = false, silent = false) => {
    if (!server || !content || busy) return;
    setBusy('save');
    const saved = await putDraft(
      content,
      overwrite && conflict ? conflict.rev : server.rev,
      silent
    );
    setBusy(null);
    if (saved && silent) {
      setAutosavedAt(new Date());
    } else if (saved) {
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
    setNotice({ kind: 'ok', text: 'Formulário com a versão da outra pessoa.' });
  };

  // ── autosave ──────────────────────────────────────────────────────
  // Runs after a structural change or a closed drawer, once the new content has
  // rendered. It never opens a dialog or a toast (that would hide "Desfazer"),
  // and it waits when the content does not pass validation or a save is going.
  const saveRef = useRef(runSave);
  useEffect(() => {
    saveRef.current = runSave;
  });
  useEffect(() => {
    if (!autosaveWanted.current || busy || !server || !content) return;
    if (sameJson(content, server.draft)) {
      autosaveWanted.current = false;
      return;
    }
    // The request stays pending while a conflict or errors block it; the
    // dependencies re-run this when they clear.
    if (conflict || errors.length > 0) return;
    autosaveWanted.current = false;
    void saveRef.current(false, true);
  }, [autosaveTick, busy, server, content, conflict, errors.length]);

  // ── stale tab ─────────────────────────────────────────────────────
  // When the tab comes back to the front, compare with the server: if another
  // person saved meanwhile, the conflict is shown before the next save fails.
  const serverRef = useRef(server);
  const busyRef = useRef(busy);
  const hasServer = server !== null;
  useEffect(() => {
    serverRef.current = server;
    busyRef.current = busy;
  });
  useEffect(() => {
    if (!hasServer) return;
    const check = async () => {
      if (document.visibilityState !== 'visible' || busyRef.current) return;
      const api = await call('GET', '/api/portal');
      if (api.status !== 200 || !api.data || !isState(api.data.portal)) return;
      const remote = api.data.portal;
      // Judge against the state NOW: a save may have landed while fetching.
      const base = serverRef.current;
      if (!base || busyRef.current || remote.rev <= base.rev) return;
      if (sameJson(remote.draft, base.draft)) {
        // Same draft (a publication, say): just a new baseline.
        setServer((prev) => (prev && prev.rev === base.rev ? remote : prev));
        return;
      }
      const mine = latest.current;
      if (!mine || sameJson(mine, base.draft)) {
        // Nothing unsaved here: take the other person's version quietly.
        setServer(remote);
        setContent(remote.draft);
        setServerErrors([]);
        return;
      }
      setConflict((prev) => prev ?? remote);
      setStaleRev(remote.rev);
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [hasServer]);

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
    // An automatic save is still going: say so instead of ignoring the click.
    if (busy && dialog !== 'reload') {
      setNotice({
        kind: 'ok',
        text: 'Aguarde o salvamento terminar e confirme de novo.',
      });
      return;
    }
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
    mobile,
    page,
    screen,
    setActiveSection: setActive,
    flash,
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
    errorsUnder,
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
    duplicateBlock,
    placeBlock,
    nudgeBlock,
    removeBlock,
    requestRemoveBlock,
    requestRemoveRow,
    removal,
    confirmRemoval,
    cancelRemoval: () => setRemoval(null),
    undo,
    // drawer
    drawer,
    openDrawer,
    closeDrawer,
    stepDrawer,
    // autosave, announcements, stale tab
    autosavedAt,
    announcement,
    announce,
    formStash,
    stale: conflict !== null && staleRev === conflict.rev,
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
