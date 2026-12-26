'use client';

import { useId, useLayoutEffect, useRef, useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import SpotHandles from './handles';

export interface ILit {
  selector: string;
  /** `die` cuts a circle. */
  shape?: 'die';
  ring?: boolean;
  /** Room around the element, in px of the table. */
  pad: number;
}

interface IProps {
  lit: ILit[];
  on: boolean;
  /** Changes when the table did: measure again. */
  tick: string;
}

interface IHole {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  ring: boolean;
}

/** Dims the table around what the step is about. Never takes clicks. */
const Spot = ({ lit, on, tick }: IProps) => {
  const handles = useCssHandles(SpotHandles);
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [holes, setHoles] = useState<IHole[]>([]);
  const litRef = useRef(lit);
  const wanted = JSON.stringify(lit);

  useLayoutEffect(() => {
    litRef.current = lit;
  });

  useLayoutEffect(() => {
    const root = svgRef.current?.parentElement;
    if (!root || !on) return;
    const read = () => {
      const base = root.getBoundingClientRect();
      // The wide table is drawn scaled; its holes are in unscaled px.
      const k = base.width / root.offsetWidth || 1;
      const next: IHole[] = [];
      litRef.current.forEach(({ selector, shape, ring = false, pad }) => {
        root.querySelectorAll(selector).forEach((el) => {
          const box = el.getBoundingClientRect();
          if (!box.width || getComputedStyle(el).visibility === 'hidden')
            return;
          let x = (box.left - base.left) / k - pad;
          let y = (box.top - base.top) / k - pad;
          let w = box.width / k + 2 * pad;
          let h = box.height / k + 2 * pad;
          let r = 12;
          if (shape === 'die') {
            const d = Math.min(w, h);
            x += (w - d) / 2;
            y += (h - d) / 2;
            w = h = d;
            r = d / 2;
          }
          next.push({ x, y, w, h, r, ring });
        });
      });
      setHoles(next);
    };
    // Again after what lifts or slides in has settled.
    const timers = [0, 180, 450].map((ms) => window.setTimeout(read, ms));
    const observer = new ResizeObserver(read);
    observer.observe(root);
    return () => {
      timers.forEach(window.clearTimeout);
      observer.disconnect();
    };
  }, [on, tick, wanted]);

  return (
    <svg
      ref={svgRef}
      className={`${handles.diceTutorSpot}${on ? ` ${applyModifiers(handles.diceTutorSpot, 'on')}` : ''}`}
      aria-hidden="true"
    >
      <filter id={`${id}soft`}>
        <feGaussianBlur stdDeviation="5" />
      </filter>
      <mask id={`${id}holes`}>
        {/* Mask values, not colours: white keeps the shade, black cuts it. */}
        <rect width="100%" height="100%" fill="white" />
        <g filter={`url(#${id}soft)`}>
          {holes.map((h, i) => (
            <rect key={i} x={h.x} y={h.y} width={h.w} height={h.h} rx={h.r} />
          ))}
        </g>
      </mask>
      <rect
        className={handles.diceTutorSpotShade}
        width="100%"
        height="100%"
        mask={`url(#${id}holes)`}
      />
      {holes
        .filter((h) => h.ring)
        .map((h, i) => (
          <rect
            key={i}
            className={handles.diceTutorSpotRing}
            x={h.x}
            y={h.y}
            width={h.w}
            height={h.h}
            rx={h.r}
          />
        ))}
    </svg>
  );
};

export default Spot;
