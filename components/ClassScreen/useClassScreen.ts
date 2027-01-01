'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { IArchetypeChoice, IClassChoice } from '@/lib/catalogChoice';
import type { IClassView } from '@/lib/classView/types';
import {
  MAX_CLASS_LEVEL,
  repertoireOf,
  totalsUntil,
  type IRepItem,
} from '@/lib/classView/screen';
import {
  isSpellList,
  pageOfItem,
  rulesCount,
  type TCatalogPage,
} from '@/lib/classView/pages';
import {
  hasFilters,
  isCatalogView,
  NO_FILTERS,
  passes,
  tabOfItem,
  type ICatalogFilters,
  type TCatalogView,
} from '@/lib/classView/catalog';
import { useCatalog } from './Catalog/useCatalog';
import type { IScreenEdit, IScreenPage, IScreenSheet, TChapter } from './types';

export interface IScreenInput {
  view: IClassView;
  sheets: IScreenSheet[];
  edit?: IScreenEdit;
  choice?: IClassChoice | IArchetypeChoice;
  /** Edition 1: an imported text waiting for review (staff). */
  hasCandidate?: boolean;
  /** Pages and the open ability live in the URL hash. */
  syncHash: boolean;
  /** Embed: navigating does not add history entries. */
  replaceHistory: boolean;
  onOpenOrders?: () => void;
  onOpenRelation?: (listId: string) => void;
}

export type TScreenMode = 'fixed' | 'flow' | 'phone';

const clamp = (n: number) => Math.min(MAX_CLASS_LEVEL, Math.max(1, n || 1));

export function useClassScreen({
  view,
  sheets,
  edit,
  choice,
  hasCandidate = false,
  syncHash,
  replaceHistory,
  onOpenOrders,
  onOpenRelation,
}: IScreenInput) {
  const [open, setOpen] = useState('');
  const items = useMemo(() => repertoireOf(view), [view]);
  const byKey = useMemo(
    () => new Map(items.map((item) => [item.key, item])),
    [items]
  );

  const chapters = useMemo(() => {
    const name = view.header.name;
    const list: IScreenPage[] = [];
    const page = (
      id: TChapter,
      label: string,
      count: number,
      question: string,
      short = label
    ) => list.push({ id, label, short, count, question });
    const total = (of: TCatalogPage) =>
      items.filter((i) => pageOfItem(view, i) === of).length;
    const archetypes = view.archetypes.filter((a) => !a.reserved).length;
    const relations = view.lists.some((l) => l.kind === 'relacao');

    page('classe', 'Visão geral', 0, `O que é um ${name}?`, 'Classe');
    if (
      view.sharedRules.length ||
      view.stances.length ||
      (view.staff && edit?.fields)
    ) {
      page('regras', 'Regras', rulesCount(view), 'Leia antes de jogar');
    }
    if (view.progression.length || edit?.level) {
      page(
        'niveis',
        'Níveis',
        view.progression.length,
        'O que entra em cada nível'
      );
    }
    if (
      view.archetypes.length ||
      view.orders.length ||
      view.domains.length ||
      edit?.addArchetype
    ) {
      page(
        'arquetipos',
        'Arquétipos',
        archetypes,
        view.archetypeLevel
          ? `Escolha no nível ${view.archetypeLevel}`
          : 'Os caminhos da classe'
      );
    }
    if (total('habilidades') || relations || edit?.addPower) {
      page(
        'habilidades',
        'Habilidades',
        total('habilidades'),
        'O que a classe e o arquétipo dão'
      );
    }
    if (total('tecnicas')) {
      const picks = totalsUntil(view, MAX_CLASS_LEVEL).techniques;
      page(
        'tecnicas',
        'Técnicas',
        total('tecnicas'),
        picks
          ? `${picks} ${picks > 1 ? 'escolhas' : 'escolha'} até o nível ${MAX_CLASS_LEVEL}`
          : 'Técnicas para escolher'
      );
    }
    if (total('magias') || (edit?.addPower && view.lists.some(isSpellList))) {
      page('magias', 'Magias', total('magias'), 'A lista inteira, por círculo');
    }
    if (view.staff || hasCandidate) {
      page(
        'pendencias',
        'Pendências',
        view.staff?.pendings.length ?? 0,
        'Só a staff vê'
      );
    }
    return list;
  }, [view, items, edit, hasCandidate]);

  const picking = choice?.kind === 'archetype' ? choice : undefined;

  const [chapter, setChapter] = useState<TChapter>(
    picking ? 'arquetipos' : 'classe'
  );
  const [stage, setStage] = useState('');
  /** Slug of the spell that fills the content area. */
  const [spell, setSpell] = useState('');
  /** Bumped to give the list back after a spell. */
  const [returns, setReturns] = useState(0);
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
    setOpen('');
    // With a sheet, looking is not changing.
    if (!manual) setSeen(n === level ? 0 : n);
    else setLevel(n);
  };

  // ── Catalog: Habilidades, Técnicas, Magias and the search ──
  const [query, setQueryState] = useState('');
  const [filters, setFilters] = useState<ICatalogFilters>(NO_FILTERS);
  const [groups, setGroups] = useState<Record<string, string>>({});
  const [chosen, setChosen] = useState<Record<string, string>>({});
  /** The last spell opened, to mark it in the list. */
  const [last, setLast] = useState('');
  /** Bumped to have the list turn to the chosen item. */
  const [reveal, setReveal] = useState(0);
  /** Where the search goes back to. */
  const [before, setBefore] = useState<TChapter>('classe');
  const patch = (next: Partial<ICatalogFilters>) =>
    setFilters((prev) => ({ ...prev, ...next }));

  const catalog = useCatalog({
    chapter,
    chosen: chosen[chapter],
    view,
    items,
    query,
    filters,
    group: groups[chapter] ?? 'all',
    level,
    arc,
    keepEmpty: !!edit?.addPower,
  });
  const setGroup = (group: string) => {
    setOpen('');
    setGroups((prev) => ({ ...prev, [chapter]: group }));
  };
  const choose = (key: string) =>
    setChosen((prev) => ({ ...prev, [chapter]: key }));

  // ── Archetypes ──
  const [compare, setCompare] = useState(false);
  const [axes, setAxes] = useState<number[]>([]);
  const [freeOnly, setFreeOnly] = useState(false);
  const [sort, setSort] = useState(-1);

  // ── Navigation ──
  const rootRef = useRef<HTMLDivElement>(null);
  const readerOpener = useRef<HTMLElement | null>(null);
  /** Where the list was when the first spell opened over it. */
  const spellReturn = useRef<{
    opener: HTMLElement | null;
    scroll: number[];
  } | null>(null);

  /** What the size of the box allows, as the stylesheet says it. */
  const readMode = () => {
    const frame = rootRef.current?.firstElementChild;
    return (
      frame ? getComputedStyle(frame).getPropertyValue('--cs-mode').trim() : ''
    ) as TScreenMode;
  };
  const [mode, setMode] = useState<TScreenMode>('fixed');
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const sizes = new ResizeObserver(() => setMode(readMode()));
    sizes.observe(root);
    return () => sizes.disconnect();
  }, []);

  /** Pages where an ability is read over the page, not in a list. */
  const readsOver = chapter === 'niveis' || chapter === 'arquetipos';

  /** The hash already dealt with: one move in history fires two events. */
  const seenHash = useRef('');
  const write = (target: string, replace: boolean) => {
    if (!syncHash) return;
    seenHash.current = target;
    const url = `${window.location.pathname}${window.location.search}#${target}`;
    if (replace) {
      window.history.replaceState(window.history.state, '', url);
      return;
    }
    // Each new entry remembers the one under it, so closing can go back.
    const csFrom = window.location.hash.slice(1) || 'classe';
    window.history.pushState({ ...window.history.state, csFrom }, '', url);
  };
  /** "Back" was asked for and has not landed yet. */
  const leavingSpell = useRef(false);

  const scrollers = () => [
    ...(rootRef.current?.querySelectorAll('[data-cs-scroll]') ?? []),
  ];

  /** A new page starts at its top, whichever box scrolls in this mode. */
  const toTop = () => scrollers().forEach((box) => (box.scrollTop = 0));

  /** Shows the spell over the list, which stays as it is underneath. */
  const showSpell = (slug: string, key?: string) => {
    setOpen('');
    setSpell(slug);
    if (key) setLast(key);
    toTop();
  };

  /** Back to the list, at the same page, scroll and focus. */
  const dismissSpell = () => {
    setSpell('');
    setReturns((n) => n + 1);
  };

  /** Opens the list of spells whole: what is shown then has every one. */
  const toSpellList = () => {
    resetList();
    spellReturn.current = null;
    setGroups((prev) => ({ ...prev, magias: 'all' }));
    setChapter(chapters.some((c) => c.id === 'magias') ? 'magias' : 'classe');
  };

  const openSpell = (item: IRepItem) => {
    const slug = item.power.spell!;
    if (chapter !== 'magias' && chapter !== 'busca') toSpellList();
    else if (!spell) {
      spellReturn.current = {
        opener: document.activeElement as HTMLElement | null,
        scroll: scrollers().map((box) => box.scrollTop),
      };
    }
    // Walking to the next one does not pile up history.
    write(`magia-${slug}`, replaceHistory || !!spell);
    showSpell(slug, item.key);
  };

  const resetList = () => {
    setQueryState('');
    setFilters(NO_FILTERS);
  };

  /** Selects the item in the list of its page, opening that page if needed. */
  const showInCatalog = (item: IRepItem, phone: boolean) => {
    const inSearch =
      chapter === 'busca' && !!catalog?.found.some((i) => i.key === item.key);
    const page: TCatalogView = inSearch ? 'busca' : pageOfItem(view, item);
    setSpell('');
    if (page !== chapter) {
      resetList();
      toTop();
      setChapter(page);
    } else if (!passes(item, filters, { level, arc })) {
      setFilters(NO_FILTERS);
    }
    if (page !== 'busca') {
      setGroups((prev) => ({
        ...prev,
        [page]: tabOfItem(item, page, arc, prev[page]),
      }));
    }
    // A spell has no reading beside the list: it is only marked there.
    if (item.power.spell) setLast(item.key);
    else setChosen((prev) => ({ ...prev, [page]: item.key }));
    setOpen(phone && !item.power.spell ? item.key : '');
    setReveal((n) => n + 1);
  };

  /** What an address asks for: on load, back/forward and inner links. */
  const apply = (target: string, fromHistory = false) => {
    // "Back" over a reading opened in the search returns to the results.
    if (fromHistory && chapter === 'busca' && open) {
      setOpen('');
      return;
    }
    if (target.startsWith('magia-')) {
      const slug = target.slice(6);
      const listed = catalog?.sections.some((s) =>
        s.items.some((i) => i.power.spell === slug)
      );
      if (!listed) toSpellList();
      else if (!spell) spellReturn.current = null;
      showSpell(slug, items.find((i) => i.power.spell === slug)?.key);
      return;
    }
    // "Back" over a spell returns to the list it was opened from.
    if (spell && fromHistory && (chapter === 'busca' || target === chapter)) {
      dismissSpell();
      return;
    }
    setSpell('');
    if (target.startsWith('h-')) {
      const key = target.slice(2);
      const item = byKey.get(key);
      if (item) {
        if (!readsOver) showInCatalog(item, true);
        else if (!item.power.spell) setOpen(key);
        return;
      }
    }
    setOpen('');
    if (target.startsWith('arq-')) {
      resetList();
      setStage(target.slice(4));
      setCompare(false);
      setChapter('arquetipos');
      return;
    }
    // The old single list: its abilities are now on their own page.
    const id = target === 'repertorio' ? 'habilidades' : target;
    if (id !== target) write(id, true);
    const next = chapters.find((c) => c.id === id)?.id ?? 'classe';
    if (next !== chapter) resetList();
    setChapter(next);
  };

  const go = (target: string) => {
    if (target.startsWith('h-')) {
      const item = byKey.get(target.slice(2));
      if (!item) return;
      const phone = readMode() === 'phone';
      // A new history entry only when "back" should close or return.
      const stays =
        readsOver || chapter === 'busca' || chapter === pageOfItem(view, item);
      if (!open) {
        readerOpener.current = document.activeElement as HTMLElement | null;
      }
      write(
        target,
        replaceHistory || (stays && (!!open || (!readsOver && !phone)))
      );
      if (readsOver) setOpen(item.key);
      else showInCatalog(item, phone);
      return;
    }
    write(target, replaceHistory);
    apply(target);
    setStage(target.startsWith('arq-') ? target.slice(4) : '');
    toTop();
  };

  const closeReader = () => {
    const page = chapter === 'busca' ? before : chapter;
    write(stage && page === 'arquetipos' ? `arq-${stage}` : page, true);
    setOpen('');
    const opener = readerOpener.current;
    requestAnimationFrame(() => {
      // The opener may have left with the panel the reading replaced.
      const home = opener?.isConnected
        ? opener
        : rootRef.current?.querySelector<HTMLElement>('[data-reader-home]');
      home?.focus({ preventScroll: true });
    });
  };

  // The hash the page was opened with, and back/forward.
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  });
  useEffect(() => {
    if (!syncHash) return;
    const fromUrl = (event?: Event) => {
      const hash = window.location.hash.slice(1);
      if (event && hash === seenHash.current) return;
      seenHash.current = hash;
      leavingSpell.current = false;
      applyRef.current(hash || 'classe', !!event);
    };
    if (window.location.hash) fromUrl();
    window.addEventListener('popstate', fromUrl);
    window.addEventListener('hashchange', fromUrl);
    return () => {
      window.removeEventListener('popstate', fromUrl);
      window.removeEventListener('hashchange', fromUrl);
    };
  }, [syncHash]);

  const closeSpell = () => {
    const list = chapter === 'busca' ? before : chapter;
    // The list is the entry under this one: replacing instead would leave it
    // there twice, and one "back" would do nothing.
    if (syncHash && window.history.state?.csFrom === list) {
      if (leavingSpell.current) return;
      leavingSpell.current = true;
      window.history.back();
      return;
    }
    write(list, true);
    dismissSpell();
  };

  // After the list is back on screen and measured again.
  useEffect(() => {
    if (!returns) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        const root = rootRef.current;
        const saved = spellReturn.current;
        if (!root) return;
        if (saved) {
          root
            .querySelectorAll('[data-cs-scroll]')
            .forEach((box, i) => (box.scrollTop = saved.scroll[i] ?? 0));
          saved.opener?.focus({ preventScroll: true });
          return;
        }
        // Opened by its address: the list shows where it is.
        const marked = root.querySelector<HTMLElement>(
          '.csIx[aria-current], .csCatRowBtn[aria-current]'
        );
        marked?.focus();
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [returns]);

  const leaveSearch = () => {
    setSpell('');
    resetList();
    setOpen('');
    setChapter(before);
    toTop();
  };

  const enterSearch = () => {
    setSpell('');
    if (chapter === 'busca') return;
    setBefore(chapter);
    setOpen('');
    setChapter('busca');
    toTop();
  };

  const setQuery = (next: string) => {
    if (next) {
      if (chapter !== 'busca') setFilters(NO_FILTERS);
      enterSearch();
      setChosen((prev) => ({ ...prev, busca: '' }));
    } else if (chapter === 'busca' && !hasFilters(filters)) {
      leaveSearch();
      return;
    }
    setQueryState(next);
  };

  const clearFilters = () => {
    if (chapter === 'busca' && !query) leaveSearch();
    else setFilters(NO_FILTERS);
  };

  /**
   * Jumps to a list with exactly these filters. A keyword or a stance crosses
   * the pages, so it opens the search.
   */
  const showCatalog = (
    page: TCatalogView,
    next: Partial<ICatalogFilters> = {}
  ) => {
    setQueryState('');
    setSpell('');
    if (page === 'busca') enterSearch();
    else {
      go(page);
      setGroups((prev) => ({ ...prev, [page]: 'all' }));
    }
    setOpen('');
    setFilters({ ...NO_FILTERS, ...next });
  };

  /** A page chosen by name (rail, bar, cards): it starts unfiltered. */
  const openPage = (id: TChapter) => {
    resetList();
    go(id);
  };

  const openItem = (item: IRepItem) => {
    if (!item.power.spell) return go(`h-${item.key}`);
    openSpell(item);
  };

  const notify = (text: string) => setToast(text);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // What is being read over the page: everywhere on the phone, elsewhere only
  // on the pages with no list to read it beside.
  // With room, a page with no list reads it where its panel was.
  const beside = open && byKey.has(open) && mode === 'fixed' && readsOver;
  const layer =
    !beside &&
    open &&
    byKey.has(open) &&
    (mode === 'phone' || !isCatalogView(chapter))
      ? open
      : '';
  const searching = chapter === 'busca';

  // "Previous" and "next" walk the list as it is shown: circle and filters.
  const spellSeq =
    spell && catalog
      ? [
          ...new Map(
            catalog.sections
              .flatMap((s) => s.items)
              .filter((i) => i.power.spell)
              .map((i) => [i.power.spell!, i])
          ).values(),
        ]
      : [];

  // "/" focuses the search; Escape closes the reading, then the search.
  const searchRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef(closeReader);
  const leaveRef = useRef<() => void>(() => {});
  const spellRef = useRef<() => void>(() => {});
  useEffect(() => {
    spellRef.current = closeSpell;
    closeRef.current = closeReader;
    leaveRef.current = leaveSearch;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // A deity page over the class keeps the keys to itself.
      const over = '.modal--open, [data-dd-open], [data-deity-layer]';
      if (document.querySelector(over)) return;
      const target = event.target as HTMLElement;
      if (event.key === 'Escape' && (spell || layer || beside || searching)) {
        event.preventDefault();
        event.stopPropagation();
        if (spell) spellRef.current();
        else if (layer || beside) closeRef.current();
        else leaveRef.current();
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
  }, [layer, beside, searching, spell]);

  return {
    view,
    items,
    byKey,
    chapters,
    chapter,
    open,
    layer,
    beside: beside ? open : '',
    mode,
    stage,
    setStage,
    spell,
    spellSeq,
    closeSpell,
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
    catalog,
    setGroup,
    choose,
    last,
    reveal,
    showCatalog,
    openPage,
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
