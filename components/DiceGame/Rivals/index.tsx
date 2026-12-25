'use client';

import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import Image from 'next/image';
import { HOODED } from '@/lib/diceGame/opponents';
import type { IOpponent } from '@/lib/diceGame/opponents';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ArrowLeftIcon } from '../../Icons';
import MusicBox from '../../MusicBox';
import VoiceSwitch from '../../VoiceSwitch';
import RivalsHandles from './handles';
import '@/styles/components/diceHall.scss';

interface IProps {
  options: IOpponent[];
  /** Slug of the chair to focus when coming back to the room. */
  focusSlug?: string;
  onPick: (opponent: IOpponent) => void;
  /** Back to the tavern. */
  onLeave: () => void;
}

/**
 * Where a chair goes, in % of the scene: spread evenly, the outer tables nearer
 * the viewer. Four chairs land on the approved drawing.
 */
const place = (i: number, count: number) => {
  const pitch = Math.min(24.33, 96 / count);
  const center = 50 + (i - (count - 1) / 2) * pitch;
  const depth = Math.min(i, count - 1 - i) % 2;
  return {
    '--seat-x': `${center}%`,
    '--seat-y': depth ? '15%' : '8%',
    '--seat-w': `${Math.min(23, pitch + 0.5)}%`,
    // Never past the edge of the scene.
    '--plaque-w': `${Math.min(24, 2 * Math.min(center, 100 - center) - 1)}cqw`,
    // With every sign up (touch), neighbours must not cover each other.
    '--plaque-touch-w': `${pitch - 0.5}cqw`,
  } as CSSProperties;
};

/** Who to play against: each one at their own table. */
const Rivals = ({ options, focusSlug, onPick, onLeave }: IProps) => {
  const handles = useCssHandles(RivalsHandles);
  const [broken, setBroken] = useState<string[]>([]);
  const focusRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    focusRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={handles.diceHall}>
      <button type="button" className={handles.diceHallBack} onClick={onLeave}>
        <ArrowLeftIcon width={20} height={20} />
        Voltar à Taverna
      </button>
      <VoiceSwitch />
      <MusicBox />
      <div className={handles.diceHallScene}>
        <Image
          src="/taverna/hub/salao.webp"
          alt=""
          fill
          unoptimized
          loading="eager"
          className={handles.diceHallBackdrop}
        />
        <h1 className={handles.diceHallTitle}>Com quem você se senta?</h1>

        <div
          className={handles.diceHallSeats}
          role="group"
          aria-label="Contra quem jogar"
        >
          {options.map((option, i) => {
            // Without a painting of their own they sit as a dark shape.
            const art =
              option.art && !broken.includes(option.art)
                ? option.art
                : undefined;
            return (
              <button
                key={option.slug}
                ref={option.slug === focusSlug ? focusRef : undefined}
                type="button"
                className={handles.diceSeat}
                style={place(i, options.length)}
                onClick={() => onPick(option)}
              >
                <span className={handles.diceSeatShadow} />
                <span className={handles.diceSeatFigure}>
                  <Image
                    src={art ?? HOODED.art!}
                    alt=""
                    fill
                    unoptimized
                    loading="eager"
                    draggable={false}
                    className={`${handles.diceSeatArt}${art ? '' : ` ${applyModifiers(handles.diceSeatArt, 'shape')}`}`}
                    onError={() => art && setBroken((list) => [...list, art])}
                  />
                </span>
                <span className={handles.diceSeatTarget} />
                <span className={handles.diceSeatPlaque}>
                  <strong className={handles.diceSeatName}>
                    {option.fullName}
                  </strong>
                  <span className={handles.diceSeatMood}>
                    {option.temperament}
                  </span>
                  <span className={handles.diceSeatLine}>{option.line}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export default Rivals;
