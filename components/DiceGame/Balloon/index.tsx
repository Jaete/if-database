'use client';

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { getBalloon, subscribeBalloon } from '@/lib/diceGame/voiceBus';
import type { IBalloon } from '@/lib/diceGame/voiceBus';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { handPlace, widePlace } from './place';
import type { IPlace } from './place';
import { balloonPath } from './shape';
import BalloonHandles from './handles';
import '@/styles/components/diceBalloon.scss';

interface IProps {
  /** Who is speaking. */
  name: string;
  table: 'wide' | 'hand';
  /** The bill is on the table. */
  ended: boolean;
}

const noBalloon = () => null;

/** Sizes the text to the free box and draws the outline around it. */
const draw = (
  balloon: HTMLElement,
  text: HTMLElement,
  path: SVGPathElement,
  place: IPlace,
  tone: IBalloon['tone']
) => {
  const shout = tone === 'grito';
  const scale = tone === 'sussurro' ? 0.9 : 1;
  const edge = shout ? place.tail * 0.72 : 0;
  const maxW = place.x[1] - place.x[0] - edge * 2;
  const maxH = place.y[1] - place.y[0] - edge * 2;
  const [py, px] = shout ? [place.pad[0] * 0.6, place.pad[1] * 0.7] : place.pad;

  Object.assign(balloon.style, { left: '0', top: '0', width: '', height: '' });
  text.style.padding = `${py}px ${px}px`;
  text.style.maxWidth = `${maxW}px`;
  let font = place.font[0] * (shout ? 1.25 : scale);
  text.style.fontSize = `${font}px`;
  while (
    (text.offsetHeight > maxH || text.scrollWidth > maxW + 1) &&
    font - 0.5 >= place.font[1] * scale
  ) {
    font -= 0.5;
    text.style.fontSize = `${font}px`;
  }
  // The box shrinks while the text keeps the same number of lines.
  const height = text.offsetHeight;
  let width = text.offsetWidth;
  while (width > 40) {
    text.style.maxWidth = `${width - 4}px`;
    if (text.offsetHeight > height || text.scrollWidth > text.clientWidth) {
      text.style.maxWidth = `${width}px`;
      break;
    }
    width -= 4;
  }

  const w = text.offsetWidth;
  const h = text.offsetHeight;
  const x = place.hug === 'dir' ? place.x[1] - edge - w : place.x[0] + edge;
  const wanted =
    place.side === 'topo'
      ? place.y[0] + edge
      : (place.y[0] + place.y[1] - h) / 2;
  // Too long for the box: it grows upwards, away from what is below.
  const y = Math.max(0, Math.min(wanted, place.y[1] - edge - h));
  const tip: [number, number] = [place.mouth[0] - x, place.mouth[1] - y];
  Object.assign(balloon.style, {
    left: `${x}px`,
    top: `${y}px`,
    width: `${w}px`,
    height: `${h}px`,
    transformOrigin: `${tip[0]}px ${tip[1]}px`,
  });
  path.setAttribute(
    'd',
    balloonPath(
      w,
      h,
      tip,
      place.side,
      tone,
      Math.min(place.radius, h / 2.4),
      Math.min(place.tail, h / 4)
    )
  );
};

/** What the opponent is saying, out of their painting. */
const Balloon = ({ name, table, ended }: IProps) => {
  const handles = useCssHandles(BalloonHandles);
  const gradient = useId();
  const line = useSyncExternalStore(subscribeBalloon, getBalloon, noBalloon);
  // Kept after the line is over, so the balloon can close.
  const [last, setLast] = useState(line);
  if (line && line !== last) setLast(line);
  const balloonRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLParagraphElement>(null);
  const pathRef = useRef<SVGPathElement>(null);

  useLayoutEffect(() => {
    const balloon = balloonRef.current;
    const root = balloon?.parentElement;
    if (!balloon || !root || !last) return;
    const fit = () => {
      const place =
        table === 'wide' ? widePlace(ended) : handPlace(root, ended);
      if (!place || !textRef.current || !pathRef.current) return;
      if (place.shift !== undefined) {
        root.style.setProperty('--dice-shift', `${place.shift}px`);
      }
      draw(balloon, textRef.current, pathRef.current, place, last.tone);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(root);
    fit();
    return () => observer.disconnect();
  }, [last, table, ended]);

  const block = handles.diceBalloon;

  return (
    <>
      {last && (
        <div
          key={last.id}
          ref={balloonRef}
          className={[
            block,
            applyModifiers(block, table),
            applyModifiers(block, last.tone ?? 'fala'),
            applyModifiers(block, line ? 'open' : 'shut'),
            ended ? applyModifiers(block, 'end') : '',
          ].join(' ')}
          aria-hidden="true"
        >
          <svg className={handles.diceBalloonShape}>
            <linearGradient id={gradient} x2="0" y2="1">
              <stop />
              <stop offset="1" />
            </linearGradient>
            <path ref={pathRef} fill={`url(#${gradient})`} />
          </svg>
          <p ref={textRef} className={handles.diceBalloonText}>
            {last.text}
          </p>
        </div>
      )}
      <p className={handles.diceBalloonSaid} role="status">
        {line ? `${name}: ${line.text}` : ''}
      </p>
    </>
  );
};

export default Balloon;
