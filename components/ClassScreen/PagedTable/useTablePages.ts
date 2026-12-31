'use client';

import { useEffect, useRef, useState } from 'react';

/** `[from, to)` rows of each page. */
type TRange = [number, number];

/** Rows of a page that fit `room`, evenly when that also fits. */
function split(heights: number[], room: number): TRange[] {
  const out: TRange[] = [];
  let from = 0;
  let used = 0;
  heights.forEach((height, i) => {
    if (i > from && used + height > room) {
      out.push([from, i]);
      from = i;
      used = 0;
    }
    used += height;
  });
  out.push([from, heights.length]);
  const size = Math.ceil(heights.length / out.length);
  const even: TRange[] = out.map((_, i) => [
    i * size,
    Math.min(heights.length, (i + 1) * size),
  ]);
  const fits = even.every(
    ([a, b]) => heights.slice(a, b).reduce((sum, h) => sum + h, 0) <= room
  );
  return fits ? even : out;
}

const rowsOf = (box: HTMLElement | null) => [
  ...(box?.querySelectorAll<HTMLTableRowElement>('tbody > tr') ?? []),
];

/** Shows only the rows of the page. */
function showRows(box: HTMLElement | null, range?: TRange) {
  rowsOf(box).forEach((row, i) => {
    row.hidden = !!range && (i < range[0] || i >= range[1]);
  });
}

const pageOf = (ranges: TRange[], row: number) =>
  Math.max(
    0,
    ranges.findIndex(([a, b]) => row >= a && row < b)
  );

/**
 * A table that does not fit its box in the "fixed" mode of the screen is cut
 * into pages of whole rows. In the other modes every row flows.
 */
export function useTablePages(current: number) {
  const rootRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const pagerRef = useRef<HTMLDivElement>(null);
  const [ranges, setRanges] = useState<TRange[]>([]);
  const [page, setPage] = useState(0);
  const rangesRef = useRef<TRange[]>([]);
  const currentRef = useRef(current);

  useEffect(() => {
    const root = rootRef.current;
    const box = boxRef.current;
    const pager = pagerRef.current;
    const table = box?.querySelector('table');
    if (!root || !box || !pager || !table) return;

    const measure = () => {
      const rows = rowsOf(box);
      const heads = [...table.querySelectorAll<HTMLElement>('thead th')];
      rows.forEach((row) => (row.hidden = false));
      heads.forEach((th) => th.style.removeProperty('width'));
      table.style.removeProperty('table-layout');
      delete table.dataset.fill;
      pager.hidden = true;
      const fixed =
        getComputedStyle(root).getPropertyValue('--cs-mode').trim() === 'fixed';
      let next: TRange[] = [];
      if (fixed && rows.length) {
        const heights = rows.map((row) => row.getBoundingClientRect().height);
        const head = table.tHead?.getBoundingClientRect().height ?? 0;
        if (
          head + heights.reduce((sum, h) => sum + h, 0) >
          box.clientHeight + 1
        ) {
          pager.hidden = false;
          next = split(heights, box.clientHeight - head - 1);
          // The columns keep the width they had with every row.
          const widths = heads.map((th) => th.getBoundingClientRect().width);
          heads.forEach((th, i) => (th.style.width = `${widths[i]}px`));
          table.style.tableLayout = 'fixed';
        }
        table.dataset.fill = '';
      }
      rangesRef.current = next;
      setRanges(next);
      const at = pageOf(next, currentRef.current);
      showRows(box, next[at]);
      setPage(at);
    };

    const sizes = new ResizeObserver(measure);
    sizes.observe(root);
    let pending = 0;
    const content = new MutationObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(measure);
    });
    content.observe(table, {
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

  // The page follows the row being read.
  useEffect(() => {
    currentRef.current = current;
    const frame = requestAnimationFrame(() => {
      const at = pageOf(rangesRef.current, current);
      showRows(boxRef.current, rangesRef.current[at]);
      setPage(at);
    });
    return () => cancelAnimationFrame(frame);
  }, [current]);

  const show = (next: number) => {
    showRows(boxRef.current, rangesRef.current[next]);
    setPage(next);
  };

  return { rootRef, boxRef, pagerRef, ranges, page, show };
}
