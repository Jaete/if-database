'use client';

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { norm } from '@/lib/classView/screen';
import { trapTab } from '@/lib/trapTab';

export interface IDropdownOption {
  value: string;
  label: string;
  hint?: string;
  count?: number;
  image?: string;
  /** Small glyph before the label; decorative. */
  mark?: ReactNode;
  /** Shown, but not to be picked. */
  disabled?: boolean;
  /** Why, under the label. */
  reason?: string;
}

/**
 * Listbox behaviour: open state, active option, keyboard (arrows, page,
 * typeahead, Escape, Tab) and where the panel goes.
 */
export function useDropdown(
  options: readonly IDropdownOption[],
  value: string,
  onChange: (next: string) => void,
  sheet: boolean,
  fit = false
) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: '', at: 0 });

  const list = query
    ? options.filter((o) => norm(o.label).includes(norm(query)))
    : options;

  const show = () => {
    setQuery('');
    setActive(
      Math.max(
        0,
        options.findIndex((o) => o.value === value)
      )
    );
    setOpen(true);
  };

  const close = (refocus = false) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  };

  const pick = (option?: IDropdownOption) => {
    if (!option || option.disabled) return;
    close(true);
    onChange(option.value);
  };

  const search = (next: string) => {
    setQuery(next);
    setActive(0);
  };

  // Fixed, placed against the trigger. An ancestor may be the containing block
  // (container queries, the sheet's layer), so its origin is measured first.
  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (!panel || !trigger) return;
    // A transformed ancestor that clips (the modal) cuts a fixed panel too.
    const traps: Element[] = [];
    for (let el = panel.parentElement; el; el = el.parentElement) {
      const style = getComputedStyle(el);
      if (style.transform !== 'none' && style.overflow !== 'visible') {
        traps.push(el);
      }
    }
    const place = () => {
      if (sheet) return;
      panel.style.left = '0px';
      panel.style.top = '0px';
      panel.style.bottom = 'auto';
      const origin = panel.getBoundingClientRect();
      const r = trigger.getBoundingClientRect();
      const edge = {
        top: 0,
        left: 0,
        right: window.innerWidth,
        bottom: window.innerHeight,
      };
      for (const trap of traps) {
        const box = trap.getBoundingClientRect();
        edge.top = Math.max(edge.top, box.top);
        edge.left = Math.max(edge.left, box.left);
        edge.right = Math.min(edge.right, box.right);
        edge.bottom = Math.min(edge.bottom, box.bottom);
      }
      // `fit`: the field's own width and a short list.
      const width = Math.min(
        fit
          ? r.width
          : Math.max(r.width, options.some((o) => o.image) ? 300 : 240),
        edge.right - edge.left - 16
      );
      const cap = !fit ? 400 : window.innerWidth < 750 ? 300 : 280;
      const gap = fit ? 4 : 6;
      const below = edge.bottom - r.bottom - 14;
      const above = r.top - edge.top - 14;
      const flip = below < 260 && above > below;
      const room = Math.min(cap, flip ? above : below);
      const height = fit ? Math.max(140, room) : room;
      panel.style.width = `${width}px`;
      panel.style.maxHeight = `${height}px`;
      const left = Math.max(
        edge.left + 8,
        Math.min(r.left, edge.right - width - 8)
      );
      const top = flip
        ? r.top - gap - Math.min(height, panel.offsetHeight)
        : r.bottom + gap;
      panel.style.left = `${left - origin.left}px`;
      panel.style.top = `${top - origin.top}px`;
    };
    place();
    window.addEventListener('scroll', place, { passive: true, capture: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, { capture: true });
      window.removeEventListener('resize', place);
    };
  }, [open, sheet, list.length, options, fit]);

  // Focus goes to the search field or the list.
  useEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const target =
      (!sheet && panel?.querySelector<HTMLElement>('input')) ||
      panel?.querySelector<HTMLElement>('[role="listbox"]');
    target?.focus({ preventScroll: true });
  }, [open, sheet]);

  useEffect(() => {
    if (!open) return;
    panelRef.current
      ?.querySelector('[data-active]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    // Window capture: whoever holds this dropdown also listens for Escape.
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      // The sheet has its veil, which closes it and gives the focus back.
      if (
        !sheet &&
        !panelRef.current?.contains(target) &&
        !triggerRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onEscape, true);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      window.removeEventListener('keydown', onEscape, true);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, sheet]);

  const onPanelKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const inInput = (event.target as HTMLElement).tagName === 'INPUT';
    const { key } = event;
    if (key === 'Tab') {
      return sheet ? trapTab(event, event.currentTarget) : close(true);
    }
    if ((event.target as HTMLElement).tagName === 'BUTTON') return;
    const count = list.length;
    const moves: Record<string, number> = {
      ArrowDown: (active + 1) % count,
      ArrowUp: (active - 1 + count) % count,
      PageDown: Math.min(count - 1, active + 8),
      PageUp: Math.max(0, active - 8),
      ...(inInput ? {} : { Home: 0, End: count - 1 }),
    };
    if (key in moves) {
      event.preventDefault();
      if (count) setActive(moves[key]);
      return;
    }
    if (key === 'Enter' || (key === ' ' && !inInput)) {
      event.preventDefault();
      return pick(list[active]);
    }
    if (!inInput && key.length === 1 && !event.ctrlKey && !event.metaKey) {
      const now = event.timeStamp;
      const buffer = typed.current;
      buffer.text = (now - buffer.at > 700 ? '' : buffer.text) + norm(key);
      buffer.at = now;
      const found = list.findIndex((o) =>
        norm(o.label).startsWith(buffer.text)
      );
      if (found > -1) setActive(found);
    }
  };

  const onTriggerKeyDown = (event: KeyboardEvent) => {
    if (!open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      show();
    }
  };

  return {
    open,
    query,
    search,
    list,
    active,
    setActive,
    show,
    close,
    pick,
    triggerRef,
    panelRef,
    onPanelKeyDown,
    onTriggerKeyDown,
  };
}
