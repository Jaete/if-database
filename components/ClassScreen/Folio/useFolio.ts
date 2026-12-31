'use client';

import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type WheelEvent,
} from 'react';

export interface IFolioFit {
  /** The most height the text may take, inside the folio's parent. */
  available: (box: HTMLElement) => number;
  /** Called with the height taken, so a sibling can use the rest. */
  done?: (box: HTMLElement, height: number) => void;
  /** Undoes `done`, before measuring again or leaving the fixed mode. */
  reset?: (box: HTMLElement) => void;
}

export interface IFolioOptions {
  /** Narrowest column, in px. */
  min: number;
  max: number;
  gap: number;
  /** `data-d` values from the roomiest to the tightest. */
  densities?: string[];
  /** The text takes only what it needs, up to `fit.available`. */
  fit?: IFolioFit;
  /** When it changes, turns to the page of the current item. */
  reveal?: number;
}

interface IPages {
  count: number;
  /** The first title of each page, for "Próxima página". */
  names: string[];
  narrow: boolean;
  /** No room for four numbers beside the "next" button. */
  tiny: boolean;
}

const ONE_PAGE: IPages = { count: 1, names: [], narrow: false, tiny: false };
const WHEEL_PAUSE = 380;
const TITLES = 'h2, h3, h4, h5';
/** What can name a page in "Próxima página". */
const NAMES = `${TITLES}, [data-hd]`;

/** The element that follows a title, even from the end of its own box. */
function after(el: Element, root: Element): Element | null {
  let node: Element | null = el;
  while (node && node !== root) {
    if (node.nextElementSibling) return node.nextElementSibling;
    node = node.parentElement;
  }
  return null;
}

const leftOf = (el: Element) => el.getClientRects()[0]?.left;

/**
 * What has to move with the title: its whole header line, when other things
 * (a count, a note) sit beside it.
 */
const headerOf = (title: HTMLElement) =>
  title.closest<HTMLElement>('[data-hd]') ?? title;

/** `break-after: avoid` is not reliable: move a title off the column's end. */
function keepTitles(flow: HTMLElement) {
  flow.querySelectorAll<HTMLElement>(TITLES).forEach((title) => {
    const header = headerOf(title);
    let next = after(header, flow);
    // A title and its subtitle stay together with what they open.
    while (next?.matches(TITLES)) next = after(next, flow);
    if (!next) return;
    const here = leftOf(header);
    const there = leftOf(next);
    if (here !== undefined && there !== undefined && there - here > 1) {
      header.style.breakBefore = 'column';
      // A forced break keeps the margin: drop it at the top of the column.
      for (let el: HTMLElement = header; el !== flow; el = el.parentElement!) {
        el.style.marginTop = '0';
        el.dataset.kept = '';
        if (el.previousElementSibling) break;
      }
    }
  });
}

function release(flow: HTMLElement) {
  flow
    .querySelectorAll<HTMLElement>(TITLES)
    .forEach((title) => headerOf(title).style.removeProperty('break-before'));
  flow.querySelectorAll<HTMLElement>('[data-kept]').forEach((el) => {
    el.style.removeProperty('margin-top');
    delete el.dataset.kept;
  });
}

/**
 * Columns of a fixed height; what does not fit becomes a numbered page. Only
 * in the "fixed" mode of the screen (`--cs-mode`): otherwise the text flows.
 */
export function useFolio({
  min,
  max,
  gap,
  densities,
  fit,
  reveal,
}: IFolioOptions) {
  const rootRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<IPages>(ONE_PAGE);
  const [page, setPage] = useState(0);
  const step = useRef(0);
  const current = useRef(0);
  const count = useRef(1);
  const wheelAt = useRef(0);
  const options = useRef({ min, max, gap, densities, fit });

  const turn = (next: number) => {
    const flow = flowRef.current;
    if (!flow || next < 0 || next >= count.current) return;
    current.current = next;
    flow.style.transform = `translateX(${-next * step.current}px)`;
    setPage(next);
  };

  useEffect(() => {
    options.current = { min, max, gap, densities, fit };
  });

  useEffect(() => {
    const root = rootRef.current;
    const view = viewRef.current;
    const flow = flowRef.current;
    const pager = pagerRef.current;
    if (!root || !view || !flow || !pager) return;
    let first = true;

    const apply = (next: IPages) => {
      count.current = next.count;
      setPages((prev) =>
        prev.count === next.count &&
        prev.narrow === next.narrow &&
        prev.tiny === next.tiny &&
        prev.names.join('\n') === next.names.join('\n')
          ? prev
          : next
      );
    };

    const clear = () => {
      release(flow);
      flow.removeAttribute('style');
      delete flow.dataset.d;
      view.style.removeProperty('height');
      delete view.dataset.paged;
      pager.hidden = true;
      const { fit } = options.current;
      if (root.parentElement) fit?.reset?.(root.parentElement);
    };

    const measure = () => {
      const { min, max, gap, densities = [''], fit } = options.current;
      clear();
      const mode = getComputedStyle(root).getPropertyValue('--cs-mode').trim();
      // A form inside (the edition 1 description) is never cut in columns.
      const form = !!flow.querySelector('textarea');
      if (mode !== 'fixed' || form) {
        // It scrolls inside the room the text had.
        if (mode === 'fixed' && fit && root.parentElement) {
          view.style.height = `${Math.floor(fit.available(root.parentElement))}px`;
        }
        current.current = 0;
        setPage(0);
        apply(ONE_PAGE);
        return;
      }
      const width = view.clientWidth;
      if (!width) return;
      const box = root.parentElement;
      let whole = false;
      if (fit && box) {
        flow.dataset.d = densities[0];
        const natural = Math.ceil(flow.getBoundingClientRect().height);
        const room = Math.floor(fit.available(box));
        whole = natural <= room;
        if (whole) view.style.height = `${natural}px`;
        else {
          pager.hidden = false;
          const margin = parseFloat(getComputedStyle(pager).marginTop) || 0;
          view.style.height = `${Math.max(0, room - pager.offsetHeight - margin)}px`;
          pager.hidden = true;
        }
      }
      view.dataset.paged = '';
      const columns = Math.max(
        1,
        Math.min(max, Math.floor((width + gap) / (min + gap)))
      );
      const lay = (density: string) => {
        release(flow);
        flow.dataset.d = density;
        flow.style.cssText = `height:${view.clientHeight}px;width:${width}px;column-count:${columns};column-gap:${gap}px;column-fill:auto`;
        keepTitles(flow);
        return Math.max(
          1,
          Math.ceil((flow.scrollWidth + gap - 4) / (width + gap))
        );
      };

      let n = 1;
      if (!whole) {
        for (const d of densities) if ((n = lay(d)) === 1) break;
      }
      if (n === 1 && !whole && columns > 1) {
        // Even the columns out, unless that pushes something off the page.
        flow.style.columnFill = 'balance';
        if (flow.scrollWidth > width + 4) flow.style.columnFill = 'auto';
      }
      step.current = width + gap;
      const names: string[] = [];
      if (n > 1) {
        pager.hidden = false;
        const tight = densities[densities.length - 1];
        n = lay(tight);
        // The same number of pages, in the roomiest version that gives it.
        for (const d of densities) if (lay(d) === n) break;
        const origin = flow.getBoundingClientRect().left;
        flow.querySelectorAll<HTMLElement>(NAMES).forEach((title) => {
          const left = leftOf(title);
          if (left === undefined) return;
          const at = Math.floor((left - origin + 2) / step.current);
          names[at] ??= title.dataset.hd ?? title.textContent ?? '';
        });
      }
      // Open on the page of the item being read.
      const marked = first && flow.querySelector('[aria-current]');
      if (marked) {
        current.current = Math.floor(
          (leftOf(marked)! - flow.getBoundingClientRect().left + 2) /
            step.current
        );
      }
      first = false;
      const at = Math.max(0, Math.min(current.current, n - 1));
      current.current = at;
      flow.style.transform = at ? `translateX(${-at * step.current}px)` : '';
      setPage(at);
      apply({
        count: n,
        names: Array.from({ length: n }, (_, i) => names[i] ?? ''),
        narrow: width < 480,
        tiny: width < 260,
      });
      if (fit?.done && box) fit.done(box, view.offsetHeight);
    };

    // Only the frame is watched: watching the content would loop.
    const frame = root.closest('[data-cs-frame]') ?? root;
    const sizes = new ResizeObserver(measure);
    sizes.observe(frame);
    // New content (an edit, a saved form): styles alone do not fire this.
    let pending = 0;
    const content = new MutationObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(measure);
    });
    content.observe(flow, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    let alive = true;
    document.fonts?.ready.then(() => alive && measure());
    return () => {
      alive = false;
      cancelAnimationFrame(pending);
      sizes.disconnect();
      content.disconnect();
    };
  }, []);

  useEffect(() => {
    // After the new selection is painted and measured.
    const frame = requestAnimationFrame(() => {
      const flow = flowRef.current;
      const marked = flow?.querySelector('[aria-current]');
      if (!flow || !marked || count.current < 2) return;
      const left = leftOf(marked)! - flow.getBoundingClientRect().left;
      turn(Math.floor((left + 2) / step.current));
    });
    return () => cancelAnimationFrame(frame);
  }, [reveal]);

  // ←/→ with nothing focused turns the first folio that has pages.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      if (event.defaultPrevented || event.altKey || event.metaKey) return;
      if (document.querySelector('.modal--open, [data-dd-open]')) return;
      const root = rootRef.current;
      // Not the folios of a list hidden under a spell.
      if (!root || !root.clientWidth || count.current < 2) return;
      const target = event.target as HTMLElement;
      if (target.closest('input, textarea, select, [contenteditable]')) return;
      if (!root.contains(target)) {
        if (target !== document.body) return;
        const screen = root.closest('[data-cs-frame]');
        const pagers = screen?.querySelectorAll('[data-pages]');
        if (pagers && pagers[0] !== root) return;
      }
      event.preventDefault();
      turn(current.current + (event.key === 'ArrowRight' ? 1 : -1));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  /** Whoever tries to scroll gets to the rest. */
  const onWheel = (event: WheelEvent) => {
    if (count.current < 2 || Math.abs(event.deltaY) < 8) return;
    if (event.timeStamp - wheelAt.current < WHEEL_PAUSE) return;
    wheelAt.current = event.timeStamp;
    turn(current.current + Math.sign(event.deltaY));
  };

  /** Tab into a later column turns to it. */
  const onFocus = (event: FocusEvent) => {
    const flow = flowRef.current;
    if (!flow || count.current < 2 || !flow.contains(event.target)) return;
    const left =
      event.target.getBoundingClientRect().left -
      flow.getBoundingClientRect().left;
    turn(Math.floor((left + 2) / step.current));
  };

  return {
    rootRef,
    viewRef,
    flowRef,
    pagerRef,
    pages,
    page,
    turn,
    onWheel,
    onFocus,
  };
}
