'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { IArchetypeChoice, IClassChoice } from '@/lib/catalogChoice';
import type { IClassView } from '@/lib/classView/types';
import {
  MAX_CLASS_LEVEL,
  repertoireOf,
  type IRepItem,
} from '@/lib/classView/screen';
import type { IScreenEdit, IScreenSheet, TChapter } from './types';

export interface IScreenInput {
  view: IClassView;
  sheets: IScreenSheet[];
  edit?: IScreenEdit;
  choice?: IClassChoice | IArchetypeChoice;
  /** Chapters and the open ability live in the URL hash. */
  syncHash: boolean;
  /** Embed: navigating does not add history entries. */
  replaceHistory: boolean;
  onOpenOrders?: () => void;
  onOpenRelation?: (listId: string) => void;
}

export interface IFilters {
  tab: string;
  only: boolean;
  activation: string;
  archetype: string;
  cost: string;
  tag: string;
  /** '' follows the default for what the class has. */
  group: string;
}

const NO_FILTERS: IFilters = {
  tab: 'all',
  only: false,
  activation: '',
  archetype: '',
  cost: '',
  tag: '',
  group: '',
};

const clamp = (n: number) => Math.min(MAX_CLASS_LEVEL, Math.max(1, n || 1));

export function useClassScreen({
  view,
  sheets,
  edit,
  choice,
  syncHash,
  replaceHistory,
  onOpenOrders,
  onOpenRelation,
}: IScreenInput) {
  const items = useMemo(() => repertoireOf(view), [view]);
  const byKey = useMemo(
    () => new Map(items.map((item) => [item.key, item])),
    [items]
  );

  const chapters = useMemo(() => {
    const name = view.header.name;
    const list: { id: TChapter; label: string; question: string }[] = [
      {
        id: 'classe',
        label: 'Classe',
        question: `O que é um ${name}?`,
      },
    ];
    if (view.progression.length || edit?.level) {
      list.push({
        id: 'niveis',
        label: 'Níveis',
        question: 'O que eu ganho em cada nível?',
      });
    }
    if (
      view.archetypes.length ||
      view.orders.length ||
      view.domains.length ||
      edit?.addArchetype
    ) {
      list.push({
        id: 'arquetipos',
        label: 'Arquétipos',
        question: `Que tipo de ${name.toLowerCase()} eu quero ser?`,
      });
    }
    if (items.length || view.lists.length || edit?.addPower) {
      list.push({
        id: 'repertorio',
        label: 'Repertório',
        question: items.some((i) => i.kind)
          ? 'O que eu posso fazer no meu turno?'
          : 'O que eu posso fazer?',
      });
    }
    if (view.staff) {
      list.push({
        id: 'pendencias',
        label: 'Pendências',
        question: 'O que falta para publicar?',
      });
    }
    return list;
  }, [view, items, edit]);

  const picking = choice?.kind === 'archetype' ? choice : undefined;

  const [chapter, setChapter] = useState<TChapter>(
    picking ? 'arquetipos' : 'classe'
  );
  const [open, setOpen] = useState('');
  const [stage, setStage] = useState('');
  const [peek, setPeek] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  // ── "Meu <classe>": the sheet, or a level and archetype marked by hand ──
  const [sheetId, setSheetId] = useState(sheets[0]?.id ?? '');
  const [manual, setManual] = useState<{ level: number; arc: string } | null>(
    sheets.length
      ? null
      : {
          level: picking ? clamp(picking.level) : 1,
          arc: picking?.draftSlug ?? picking?.currentSlug ?? '',
        }
  );
  const sheet = sheets.find((s) => s.id === sheetId) ?? sheets[0];
  const hasArchetype = (id?: string) =>
    view.archetypes.some((a) => a.id === id && !a.reserved);
  const level = manual ? manual.level : clamp(sheet.level);
  const arc = manual
    ? manual.arc
    : hasArchetype(sheet.archetype)
      ? (sheet.archetype as string)
      : '';
  /** A level being looked at that is not the reader's own. */
  const [seen, setSeen] = useState(0);

  const setLevel = (next: number) => {
    setSeen(0);
    setManual({ level: clamp(next), arc });
  };
  const setArc = (next: string) => setManual({ level, arc: next });
  const simulate = () => setManual({ level, arc });
  const backToSheet = () => {
    setSeen(0);
    setManual(null);
  };
  const chooseSheet = (id: string) => {
    setSheetId(id);
    setSeen(0);
  };
  const lookAt = (n: number) => {
    // With a sheet, looking is not changing.
    if (!manual) setSeen(n === level ? 0 : n);
    else setLevel(n);
  };

  // ── Repertoire ──
  const [query, setQueryState] = useState('');
  const [filters, setFilters] = useState<IFilters>(NO_FILTERS);
  const patch = (next: Partial<IFilters>) =>
    setFilters((prev) => ({ ...prev, ...next }));
  const clearFilters = () => {
    setQueryState('');
    setFilters((prev) => ({ ...NO_FILTERS, group: prev.group }));
  };

  // ── Archetypes ──
  const [compare, setCompare] = useState(false);
  const [axes, setAxes] = useState<number[]>([]);
  const [freeOnly, setFreeOnly] = useState(false);
  const [sort, setSort] = useState(-1);

  // ── Navigation ──
  const rootRef = useRef<HTMLDivElement>(null);
  const readerOpener = useRef<HTMLElement | null>(null);
  const peekOpener = useRef<HTMLElement | null>(null);

  const apply = (target: string) => {
    if (target.startsWith('h-')) {
      const key = target.slice(2);
      const item = byKey.get(key);
      if (item) {
        // Linked items (grimoire spells) have no reader: the hash is ignored.
        if (!item.linked) setOpen(key);
        return;
      }
    }
    setOpen('');
    if (target.startsWith('arq-')) {
      setStage(target.slice(4));
      setCompare(false);
      setChapter('arquetipos');
      return;
    }
    const found = chapters.find((c) => c.id === target);
    setChapter(found?.id ?? 'classe');
  };

  const write = (target: string, replace: boolean) => {
    if (!syncHash) return;
    const url = `${window.location.pathname}${window.location.search}#${target}`;
    window.history[replace ? 'replaceState' : 'pushState'](
      window.history.state,
      '',
      url
    );
  };

  const toTop = () => {
    const root = rootRef.current;
    if (root && root.getBoundingClientRect().top < 0) {
      root.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  };

  const go = (target: string) => {
    if (target.startsWith('h-') && !open) {
      readerOpener.current = document.activeElement as HTMLElement | null;
    }
    write(target, replaceHistory);
    apply(target);
    if (!target.startsWith('h-')) {
      setStage(target.startsWith('arq-') ? target.slice(4) : '');
      toTop();
    }
  };

  const closeReader = () => {
    write(stage && chapter === 'arquetipos' ? `arq-${stage}` : chapter, true);
    setOpen('');
    readerOpener.current?.focus({ preventScroll: true });
  };

  // The hash the page was opened with, and back/forward.
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });
  useEffect(() => {
    if (!syncHash) return;
    const fromUrl = () =>
      applyRef.current(window.location.hash.slice(1) || 'classe');
    if (window.location.hash) fromUrl();
    window.addEventListener('popstate', fromUrl);
    window.addEventListener('hashchange', fromUrl);
    return () => {
      window.removeEventListener('popstate', fromUrl);
      window.removeEventListener('hashchange', fromUrl);
    };
  }, [syncHash]);

  const setQuery = (next: string) => {
    setQueryState(next);
    if (next && chapter !== 'repertorio') {
      patch({ tab: 'all' });
      go('repertorio');
    }
  };

  /** Jumps to the repertoire with exactly these filters. */
  const showRepertoire = (next: Partial<IFilters>) => {
    setQueryState('');
    setFilters((prev) => ({ ...NO_FILTERS, group: prev.group, ...next }));
    go('repertorio');
  };

  const openItem = (item: IRepItem) => {
    if (!item.power.spell) return go(`h-${item.key}`);
    peekOpener.current = document.activeElement as HTMLElement | null;
    setPeek(item.power.spell);
  };

  const closePeek = () => {
    setPeek(null);
    peekOpener.current?.focus({ preventScroll: true });
  };

  const notify = (text: string) => setToast(text);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // "/" focuses the search; Escape closes the reading panel.
  const searchRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(closeReader);
  useEffect(() => {
    closeRef.current = closeReader;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector('.modal--open, [data-dd-open]')) return;
      const target = event.target as HTMLElement;
      // With a spell open over the reader, Escape belongs to the spell.
      if (event.key === 'Escape' && open && !peek) {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
        return;
      }
      if (
        event.key === '/' &&
        !['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) &&
        !target.isContentEditable
      ) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, peek]);

  return {
    view,
    items,
    byKey,
    chapters,
    chapter,
    open,
    stage,
    setStage,
    peek,
    closePeek,
    toast,
    notify,
    edit,
    choice: picking,
    sheets,
    sheet,
    chooseSheet,
    manual: !!manual,
    level,
    arc,
    setLevel,
    setArc,
    simulate,
    backToSheet,
    seen,
    lookAt,
    query,
    setQuery,
    filters,
    patch,
    clearFilters,
    showRepertoire,
    compare,
    setCompare,
    axes,
    toggleAxis: (i: number) =>
      setAxes((prev) =>
        prev.includes(i) ? prev.filter((n) => n !== i) : [...prev, i]
      ),
    freeOnly,
    setFreeOnly,
    sort,
    setSort,
    go,
    openItem,
    closeReader,
    rootRef,
    searchRef,
    onOpenOrders,
    onOpenRelation,
  };
}

/** What the chapters receive: everything but the DOM refs of the shell. */
export type IScreen = Omit<
  ReturnType<typeof useClassScreen>,
  'rootRef' | 'searchRef'
>;
