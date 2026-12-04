'use client';

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { useAuth } from '@/app/context/AuthContext';
import type { QuestionKind, QuestionStatus } from '@/db/questions/question';
import {
  BOARD_BANDS,
  DEFAULT_STATUS_FILTER,
  STATUSES,
  boardBandOf,
  matchesFilters,
  normalizeText,
  questionSearchText,
  type BoardBand,
  type IQuestionFilters,
  type IQuestionView,
} from '@/lib/questionView';

export type BoardAccess = 'ok' | 'anonymous' | 'denied';
export type BoardPhase = 'ready' | 'loading' | 'error' | 'denied';

export interface IBoardSection {
  key: string;
  title: string;
  subtitle?: string;
  /** Id do elemento da seção dentro da faixa. */
  anchor: string;
  items: IQuestionView[];
}

export interface IBoardGroup {
  band: BoardBand;
  /** Id do cabeçalho da faixa. */
  anchor: string;
  count: number;
  sections: IBoardSection[];
}

export interface IBoardBar {
  key: string;
  title: string;
  group: 'narrator' | 'project';
  total: number;
  counts: Record<QuestionKind, number>;
  /** Para onde o clique leva: a primeira ocorrência da seção na lista. */
  anchor: string;
}

const emptyCounts = (): Record<QuestionKind, number> => ({
  decide: 0,
  missingText: 0,
  verify: 0,
});

export const groupAnchor = (band: BoardBand) => `question-group-${band}`;
export const sectionAnchor = (band: BoardBand, sectionKey: string) =>
  `question-section-${band}-${sectionKey}`;

interface IParams {
  initialQuestions: IQuestionView[] | null;
  access: BoardAccess;
}

export const useQuestionBoard = ({ initialQuestions, access }: IParams) => {
  const { user } = useAuth();
  const [questions, setQuestions] = useState<IQuestionView[] | null>(
    initialQuestions
  );
  const [fetchState, setFetchState] = useState<'idle' | 'error' | 'denied'>(
    'idle'
  );
  const [attempt, setAttempt] = useState(0);

  const [statusFilter, setStatusFilter] = useState<
    Record<QuestionStatus, boolean>
  >(DEFAULT_STATUS_FILTER);
  const [band, setBand] = useState<BoardBand | null>(null);
  const [kind, setKind] = useState<QuestionKind | null>(null);
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [pinned, setPinned] = useState<ReadonlySet<string>>(new Set());
  // Cartões com rascunho não salvo: ficam à vista e seguram o fechamento da aba.
  const [dirtyKeys, setDirtyKeys] = useState<ReadonlySet<string>>(new Set());
  const kept = useMemo(
    () => (dirtyKeys.size ? new Set([...pinned, ...dirtyKeys]) : pinned),
    [pinned, dirtyKeys]
  );
  const setDirty = useCallback((key: string, dirty: boolean) => {
    setDirtyKeys((prev) => {
      if (prev.has(key) === dirty) return prev;
      const next = new Set(prev);
      if (dirty) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);
  const hasDrafts = dirtyKeys.size > 0;
  useEffect(() => {
    if (!hasDrafts) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasDrafts]);
  const [noticeOpen, setNoticeOpen] = useState(true);
  const [currentAnchor, setCurrentAnchor] = useState<string | null>(null);

  // Entrou depois do carregamento da página (login na própria tela): a lista
  // não veio do servidor, então é buscada aqui, e só para quem pode.
  // Se o servidor já liberou (`ok`), busca sem esperar o usuário do contexto,
  // que pode falhar a verificação e deixar a tela carregando para sempre.
  const canFetch =
    !questions &&
    access !== 'denied' &&
    (access === 'ok' || !!user?.canUseQuestions);

  useEffect(() => {
    if (!canFetch) return;
    let cancelled = false;
    fetch('/api/questions', { credentials: 'include' })
      .then(async (response) => {
        if (cancelled) return;
        if (response.status === 401 || response.status === 403) {
          setFetchState('denied');
          return;
        }
        const payload = await response.json().catch(() => null);
        if (!response.ok || !Array.isArray(payload?.questions)) {
          setFetchState('error');
          return;
        }
        setQuestions(payload.questions);
      })
      .catch(() => {
        if (!cancelled) setFetchState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [canFetch, attempt]);

  const retry = () => {
    setFetchState('idle');
    setAttempt((value) => value + 1);
  };

  const phase: BoardPhase = questions
    ? 'ready'
    : access === 'denied' ||
        fetchState === 'denied' ||
        (user && !user.canUseQuestions)
      ? 'denied'
      : fetchState === 'error'
        ? 'error'
        : 'loading';

  const filters: IQuestionFilters = useMemo(
    () => ({
      status: statusFilter,
      band,
      kind,
      query: normalizeText(deferredQuery).trim(),
    }),
    [statusFilter, band, kind, deferredQuery]
  );

  const searchIndex = useMemo(
    () =>
      new Map(
        (questions ?? []).map((q) => [q.key, questionSearchText(q)] as const)
      ),
    [questions]
  );

  const derived = useMemo(() => {
    const list = questions ?? [];
    const text = (q: IQuestionView) => searchIndex.get(q.key) ?? '';

    const statusCounts: Record<QuestionStatus, number> = {
      open: 0,
      answered: 0,
      applied: 0,
    };
    const bandCounts: Record<BoardBand, number> = {
      upTo10: 0,
      above10: 0,
      noLevel: 0,
      project: 0,
    };
    const kindCounts: Record<QuestionKind, number> = emptyCounts();
    const bars = new Map<string, IBoardBar>();
    // Seções em ordem de exibição: narrador primeiro, projeto por último.
    const sections = new Map<
      string,
      {
        key: string;
        title: string;
        subtitle?: string;
        order: number;
        project: boolean;
      }
    >();
    const byBandSection = new Map<string, IQuestionView[]>();

    for (const q of list) {
      const qBand = boardBandOf(q);
      const project = qBand === 'project';
      if (!sections.has(q.sectionKey)) {
        sections.set(q.sectionKey, {
          key: q.sectionKey,
          title: q.sectionTitle,
          subtitle: q.sectionSubtitle,
          order: q.sectionOrder,
          project,
        });
      }
      if (matchesFilters(q, filters, text(q), { ignore: 'status' })) {
        statusCounts[q.status] += 1;
      }
      if (matchesFilters(q, filters, text(q), { ignore: 'band' })) {
        bandCounts[qBand] += 1;
      }
      if (matchesFilters(q, filters, text(q), { ignore: 'kind' })) {
        kindCounts[q.kind] += 1;
      }
      if (matchesFilters(q, filters, text(q))) {
        let bar = bars.get(q.sectionKey);
        if (!bar) {
          bar = {
            key: q.sectionKey,
            title: q.sectionTitle,
            group: project ? 'project' : 'narrator',
            total: 0,
            counts: emptyCounts(),
            anchor: '',
          };
          bars.set(q.sectionKey, bar);
        }
        bar.total += 1;
        bar.counts[q.kind] += 1;
      }
      if (matchesFilters(q, filters, text(q), { pinned: kept })) {
        const slot = `${qBand}|${q.sectionKey}`;
        const items = byBandSection.get(slot);
        if (items) items.push(q);
        else byBandSection.set(slot, [q]);
      }
    }

    const ordered = [...sections.values()].sort((a, b) => a.order - b.order);
    const groups: IBoardGroup[] = [];
    for (const groupBand of BOARD_BANDS) {
      const wantProject = groupBand === 'project';
      const groupSections: IBoardSection[] = [];
      for (const section of ordered) {
        if (section.project !== wantProject) continue;
        const items = byBandSection.get(`${groupBand}|${section.key}`);
        if (!items?.length) continue;
        groupSections.push({
          key: section.key,
          title: section.title,
          subtitle: section.subtitle,
          anchor: sectionAnchor(groupBand, section.key),
          items: [...items].sort((a, b) => a.order - b.order),
        });
      }
      if (!groupSections.length) continue;
      groups.push({
        band: groupBand,
        anchor: groupAnchor(groupBand),
        count: groupSections.reduce((sum, s) => sum + s.items.length, 0),
        sections: groupSections,
      });
    }

    for (const bar of bars.values()) {
      for (const group of groups) {
        const hit = group.sections.find((s) => s.key === bar.key);
        if (hit) {
          bar.anchor = hit.anchor;
          break;
        }
      }
    }
    const orderedBars = ordered
      .map((section) => bars.get(section.key))
      .filter((bar): bar is IBoardBar => !!bar);

    const total = list.length;
    const answered = list.filter((q) => q.status !== 'open').length;
    const applied = list.filter((q) => q.status === 'applied').length;
    const visible = groups.reduce((sum, g) => sum + g.count, 0);

    return {
      statusCounts,
      bandCounts,
      kindCounts,
      bars: orderedBars,
      groups,
      totals: { total, answered, applied },
      visible,
    };
  }, [questions, searchIndex, filters, kept]);

  const unpin = () => setPinned((prev) => (prev.size ? new Set() : prev));

  const toggleStatus = (status: QuestionStatus) => {
    setStatusFilter((prev) => ({ ...prev, [status]: !prev[status] }));
    unpin();
  };
  const toggleBand = (value: BoardBand) => {
    setBand((prev) => (prev === value ? null : value));
    unpin();
  };
  const toggleKind = (value: QuestionKind) => {
    setKind((prev) => (prev === value ? null : value));
    unpin();
  };
  const changeQuery = (value: string) => {
    setQuery(value);
    unpin();
  };
  const clearFilters = () => {
    setStatusFilter(DEFAULT_STATUS_FILTER);
    setBand(null);
    setKind(null);
    setQuery('');
    unpin();
  };

  const hasActiveFilters =
    !!band ||
    !!kind ||
    !!query.trim() ||
    STATUSES.some((s) => statusFilter[s] !== DEFAULT_STATUS_FILTER[s]);

  // Troca a dúvida pela versão que o servidor devolveu e a mantém à vista,
  // mesmo que o status novo a tire do filtro.
  const replaceQuestion = useCallback((updated: IQuestionView) => {
    setQuestions((prev) =>
      prev ? prev.map((q) => (q.key === updated.key ? updated : q)) : prev
    );
    setPinned((prev) => new Set(prev).add(updated.key));
  }, []);

  const goTo = useCallback((anchor: string) => {
    setCurrentAnchor(anchor);
    document.getElementById(anchor)?.scrollIntoView({ block: 'start' });
  }, []);

  // Marca na navegação lateral a seção que está no topo da tela.
  const sectionSignature = derived.groups
    .flatMap((g) => g.sections.map((s) => s.anchor))
    .join('|');
  useEffect(() => {
    if (!sectionSignature) return;
    const nodes = Array.from(
      document.querySelectorAll<HTMLElement>('[id^="question-section-"]')
    );
    const visibleIds = new Set<string>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visibleIds.add(entry.target.id);
          else visibleIds.delete(entry.target.id);
        }
        const first = nodes.find((node) => visibleIds.has(node.id));
        if (first) setCurrentAnchor(first.id);
      },
      { rootMargin: '-10% 0px -80% 0px' }
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [sectionSignature]);

  return {
    phase,
    retry,
    filters: { status: statusFilter, band, kind, query },
    hasActiveFilters,
    toggleStatus,
    toggleBand,
    toggleKind,
    changeQuery,
    clearFilters,
    replaceQuestion,
    setDirty,
    noticeOpen,
    dismissNotice: () => setNoticeOpen(false),
    currentAnchor,
    goTo,
    ...derived,
  };
};
