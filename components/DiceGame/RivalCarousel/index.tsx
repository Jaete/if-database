'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { HOODED, theFoe } from '@/lib/diceGame/opponents';
import type { IOpponent } from '@/lib/diceGame/opponents';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ArrowLeftIcon } from '../../Icons';
import MusicBox from '../../MusicBox';
import VoiceSwitch from '../../VoiceSwitch';
import RivalCarouselHandles from './handles';
import '@/styles/components/diceCarousel.scss';

interface IProps {
  options: IOpponent[];
  /** Slug of the chair to show when coming back to the room. */
  focusSlug?: string;
  onPick: (opponent: IOpponent) => void;
  /** Back to the tavern. */
  onLeave: () => void;
}

/** Who to play against on a phone: one chair at a time, swiped. */
const RivalCarousel = (props: IProps) => {
  const { options, focusSlug, onPick, onLeave } = props;
  const handles = useCssHandles(RivalCarouselHandles);
  const [seen, setSeen] = useState(() =>
    Math.max(
      0,
      options.findIndex((o) => o.slug === focusSlug)
    )
  );
  const [broken, setBroken] = useState<string[]>([]);
  const trackRef = useRef<HTMLDivElement>(null);
  const sitRef = useRef<HTMLButtonElement>(null);
  const seenRef = useRef(seen);
  const rival = options[seen];

  const artOf = (option: IOpponent) =>
    option.art && !broken.includes(option.art) ? option.art : undefined;

  const scrollTo = (index: number, smooth = true) => {
    const track = trackRef.current;
    const chair = track?.children[index] as HTMLElement | undefined;
    if (!track || !chair) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    track.scrollTo({
      left: chair.offsetLeft + chair.offsetWidth / 2 - track.clientWidth / 2,
      behavior: smooth && !still ? 'smooth' : 'auto',
    });
  };

  const look = () => {
    const track = trackRef.current;
    if (!track) return;
    const middle = track.scrollLeft + track.clientWidth / 2;
    let best = 0;
    let gap = Infinity;
    [...track.children].forEach((child, i) => {
      const chair = child as HTMLElement;
      const away = Math.abs(chair.offsetLeft + chair.offsetWidth / 2 - middle);
      if (away < gap) {
        gap = away;
        best = i;
      }
    });
    seenRef.current = best;
    setSeen(best);
  };

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    // Also keeps the same chair in the middle through a rotation.
    const observer = new ResizeObserver(() => scrollTo(seenRef.current, false));
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    sitRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={handles.diceCarousel}>
      <div className={handles.diceCarouselTop}>
        <button
          type="button"
          className={handles.diceCarouselBack}
          onClick={onLeave}
        >
          <ArrowLeftIcon width={20} height={20} />
          Voltar à Taverna
        </button>
        <VoiceSwitch />
        <MusicBox />
      </div>
      <h1 className={handles.diceCarouselTitle}>Com quem você se senta?</h1>

      <div
        ref={trackRef}
        className={handles.diceCarouselTrack}
        tabIndex={0}
        role="group"
        aria-label="Rivais: deslize para o lado"
        onScroll={look}
        onKeyDown={(e) => {
          const by = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          if (!by) return;
          e.preventDefault();
          scrollTo(Math.min(options.length - 1, Math.max(0, seen + by)));
        }}
      >
        {options.map((option, i) => {
          const art = artOf(option);
          const on = i === seen;
          return (
            <div
              key={option.slug}
              className={`${handles.diceCarouselChair}${on ? ` ${applyModifiers(handles.diceCarouselChair, 'on')}` : ''}`}
              onClick={() => (on ? onPick(option) : scrollTo(i))}
            >
              <Image
                src={art ?? HOODED.art!}
                alt=""
                width={1008}
                height={1536}
                unoptimized
                loading="eager"
                draggable={false}
                className={`${handles.diceCarouselArt}${art ? '' : ` ${applyModifiers(handles.diceCarouselArt, 'shape')}`}`}
                onError={() => art && setBroken((list) => [...list, art])}
              />
              <div className={handles.diceCarouselSign}>
                <strong>{option.fullName}</strong>
                <em>{option.temperament}</em>
                <span>{option.line}</span>
              </div>
            </div>
          );
        })}
      </div>

      <div className={handles.diceCarouselFoot}>
        <div className={handles.diceCarouselFaces}>
          {options.map((option, i) => (
            <button
              key={option.slug}
              type="button"
              className={handles.diceCarouselFace}
              aria-label={`Ver ${option.fullName}`}
              aria-pressed={i === seen}
              onClick={() => scrollTo(i)}
            >
              <span>
                <Image
                  src={artOf(option) ?? HOODED.art!}
                  alt=""
                  width={1008}
                  height={1536}
                  unoptimized
                  loading="eager"
                  draggable={false}
                  className={handles.diceCarouselFaceArt}
                />
              </span>
            </button>
          ))}
        </div>
        <button
          ref={sitRef}
          type="button"
          className={handles.diceCarouselSit}
          onClick={() => onPick(rival)}
        >
          Sentar com {theFoe(rival)}
        </button>
      </div>
    </div>
  );
};

export default RivalCarousel;
