'use client';

import { useLayoutEffect, useRef } from 'react';

/** The art never takes more than this share of the box. */
const ART_SHARE = 0.46;

/** The letter sizes of the description, roomiest first: short text grows. */
export const textDensities = (length: number) =>
  length < 900 ? ['g', 'm', 'p'] : ['m', 'p'];

/** The height a flow needs at this width, in this many columns. */
function naturalHeight(flow: HTMLElement, columns: number, density: string) {
  const view = flow.parentElement!;
  const gap = columns > 1 ? 36 : 0;
  const clone = flow.cloneNode(true) as HTMLElement;
  clone.dataset.d = density;
  clone.style.cssText = `position:absolute;visibility:hidden;top:0;left:0;transition:none;width:${view.clientWidth}px;column-count:${columns};column-gap:${gap}px`;
  view.appendChild(clone);
  const height = Math.ceil(clone.getBoundingClientRect().height);
  clone.remove();
  return height;
}

/**
 * In the fixed mode the art gives up height to the text; only then does the
 * letter shrink (the folio's densities), and only then the text becomes pages.
 * `content` changes whenever what is measured does.
 */
export function useSpellLayout(content: string) {
  const rootRef = useRef<HTMLElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const hero = heroRef.current;
    const title = titleRef.current;
    if (!root || !hero || !title) return;

    const measure = () => {
      hero.style.removeProperty('height');
      hero.style.removeProperty('--ring');
      const mode = getComputedStyle(root).getPropertyValue('--cs-mode').trim();
      const text = textRef.current?.querySelector<HTMLElement>('.csFolioFlow');
      const sheet =
        sheetRef.current?.querySelector<HTMLElement>('.csFolioFlow');
      if (mode !== 'fixed' || !text || !sheet) return;
      const style = getComputedStyle(root);
      const gap = parseFloat(style.rowGap) || 0;
      const bar = root.firstElementChild as HTMLElement;
      const room = root.clientHeight - bar.offsetHeight - 2 * gap;
      const min = title.offsetHeight + 8;
      const max = Math.max(min, Math.round(root.clientHeight * ART_SHARE));
      const length = text.textContent?.length ?? 0;
      const width = text.parentElement!.clientWidth;
      const columns = length < 420 || width < 340 * 2 + 36 ? 1 : 2;
      let height = min;
      search: for (const d of textDensities(length)) {
        for (const s of ['m', 'p']) {
          const need = Math.max(
            naturalHeight(text, columns, d),
            naturalHeight(sheet, 1, s)
          );
          // A little slack: a column never breaks exactly at the middle.
          const left = room - need - 12;
          if (left >= min) {
            height = Math.min(left, max);
            break search;
          }
        }
      }
      hero.style.height = `${height}px`;
      hero.style.setProperty(
        '--ring',
        `${Math.min(360, Math.max(160, height * 0.86))}px`
      );
    };

    measure();
    const sizes = new ResizeObserver(measure);
    sizes.observe(root);
    let alive = true;
    document.fonts?.ready.then(() => alive && measure());
    return () => {
      alive = false;
      sizes.disconnect();
    };
  }, [content]);

  return { rootRef, heroRef, titleRef, textRef, sheetRef };
}
