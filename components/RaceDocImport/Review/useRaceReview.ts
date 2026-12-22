'use client';

import {
  useId,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react';
import type { IRaceReview, IReviewItem } from '@/lib/raceDoc/review';

export type TReviewFilter = 'diff' | 'all';

// Same breakpoint as the SCSS container query that folds the rows.
const COMPACT_QUERY = '(max-width: 40rem)';

const subscribe = (notify: () => void) => {
  const query = window.matchMedia(COMPACT_QUERY);
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
};

const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * State of the read-only review: the filter, the row the reader is on, which
 * rows are open on a narrow screen and which long texts are shown whole.
 * Nothing here is a decision; the document always wins.
 */
export function useRaceReview(review: IRaceReview) {
  const [filter, setFilter] = useState<TReviewFilter>('diff');
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [full, setFull] = useState<Set<string>>(new Set());
  const rootId = useId();
  const compact = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(COMPACT_QUERY).matches,
    () => false
  );

  const isShown = (item: IReviewItem) =>
    filter === 'all' || item.state !== 'same';
  const visible = review.groups.flatMap((g) => g.items.filter(isShown));
  const current = visible.find((i) => i.id === currentId) ?? visible[0];
  const position = current ? visible.indexOf(current) : -1;
  const activeGroup = review.groups.find((g) =>
    g.items.some((i) => i.id === current?.id)
  )?.id;

  const rowOf = (id: string) =>
    Array.from(
      document
        .getElementById(rootId)
        ?.querySelectorAll<HTMLElement>('[data-rv-item]') ?? []
    ).find((el) => el.dataset.rvItem === id);

  const reveal = (el: HTMLElement | undefined, focus: boolean) => {
    if (!el) return;
    el.scrollIntoView({
      behavior: reducedMotion() ? 'auto' : 'smooth',
      block: 'center',
    });
    if (focus) el.focus({ preventScroll: true });
  };

  const goTo = (index: number) => {
    const next = visible[Math.min(Math.max(index, 0), visible.length - 1)];
    if (!next) return;
    setCurrentId(next.id);
    if (compact) setOpen((s) => new Set(s).add(next.id));
    // The row may need a render to become tabbable; focus after the state lands.
    requestAnimationFrame(() => reveal(rowOf(next.id), true));
  };

  const jumpGroup = (groupId: string) => {
    const group = review.groups.find((g) => g.id === groupId);
    const first = group?.items.find(isShown);
    if (first) {
      goTo(visible.indexOf(first));
      return;
    }
    const el = Array.from(
      document
        .getElementById(rootId)
        ?.querySelectorAll<HTMLElement>('[data-rv-group]') ?? []
    ).find((node) => node.dataset.rvGroup === groupId);
    reveal(el, false);
  };

  const toggle = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };

  /** J/K and the arrows walk the rows, only while a row itself has focus. */
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    if (!target.hasAttribute('data-rv-item')) return;
    const key = event.key.toLowerCase();
    if (key === 'j' || key === 'arrowdown') {
      event.preventDefault();
      goTo(position + 1);
    } else if (key === 'k' || key === 'arrowup') {
      event.preventDefault();
      goTo(position - 1);
    }
  };

  return {
    rootId,
    filter,
    setFilter: (value: TReviewFilter) => {
      setFilter(value);
      setCurrentId(null);
    },
    visible,
    current,
    position,
    activeGroup,
    compact,
    isShown,
    isOpen: (id: string) => open.has(id),
    isFull: (id: string) => full.has(id),
    toggleOpen: (id: string) => setOpen((s) => toggle(s, id)),
    toggleFull: (id: string) => setFull((s) => toggle(s, id)),
    focusRow: (id: string) => setCurrentId(id),
    prev: () => goTo(position - 1),
    next: () => goTo(position + 1),
    jumpGroup,
    onKeyDown,
  };
}
