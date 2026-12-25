'use client';

import { useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { HOODED } from '@/lib/diceGame/opponents';
import type { IOpponent } from '@/lib/diceGame/opponents';
import { formatPoints } from '@/lib/diceGame/text';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ArrowLeftIcon, BookBookmarkIcon } from '../../Icons';
import MusicBox from '../../MusicBox';
import VoiceSwitch from '../../VoiceSwitch';
import PhysicsSwitch from '../PhysicsSwitch';
import { GOALS, USUAL } from '../goals';
import GoalsHandles from './handles';
import '@/styles/components/diceGoals.scss';

interface IProps {
  /** Who was chosen to sit across. */
  foe: IOpponent;
  physics: boolean;
  onPhysicsChange: (on: boolean) => void;
  onPhysicsAsk: (latch: HTMLElement) => void;
  onPick: (goal: number) => void;
  onSwap: () => void;
  onRules: () => void;
  /** Back to the tavern. */
  onLeave: () => void;
}

/** How far to play: the rival at the table and a drink for each goal. */
const Goals = (props: IProps) => {
  const { foe, physics, onPhysicsChange, onPhysicsAsk, onPick } = props;
  const { onSwap, onRules, onLeave } = props;
  const handles = useCssHandles(GoalsHandles);
  const [broken, setBroken] = useState(false);
  const swapRef = useRef<HTMLButtonElement>(null);
  // Without a painting of their own they sit as a dark shape.
  const art = broken ? undefined : foe.art;

  useEffect(() => {
    swapRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className={handles.diceGoals}>
      <div className={handles.diceGoalsScene}>
        <Image
          src="/taverna/hub/salao.webp"
          alt=""
          fill
          unoptimized
          loading="eager"
          className={handles.diceGoalsBackdrop}
        />
        <div className={handles.diceGoalsRival}>
          <div className={handles.diceGoalsFigure}>
            <Image
              src={art ?? HOODED.art!}
              alt=""
              fill
              unoptimized
              loading="eager"
              draggable={false}
              className={`${handles.diceGoalsArt}${art ? '' : ` ${applyModifiers(handles.diceGoalsArt, 'shape')}`}`}
              onError={() => setBroken(true)}
            />
          </div>
        </div>
        <Image
          src="/taverna/meta/mesa.webp"
          alt=""
          width={1672}
          height={941}
          unoptimized
          loading="eager"
          draggable={false}
          className={handles.diceGoalsTable}
        />

        <header className={handles.diceSign}>
          <h1 className={handles.diceSignTitle}>Até quanto?</h1>
          <p className={handles.diceSignText}>
            Quem guardar esse tanto de pontos primeiro leva a mesa.
          </p>
        </header>
        <button
          type="button"
          className={`${handles.diceCorner} ${applyModifiers(handles.diceCorner, 'leave')}`}
          onClick={onLeave}
        >
          <ArrowLeftIcon width={20} height={20} />
          Voltar à Taverna
        </button>
        <button
          ref={swapRef}
          type="button"
          className={`${handles.diceCorner} ${applyModifiers(handles.diceCorner, 'swap')}`}
          onClick={onSwap}
        >
          Trocar de rival
        </button>

        {GOALS.map(({ goal, name, turns, art: drink }, i) => (
          <button
            key={goal}
            type="button"
            className={`${handles.diceDrink} ${applyModifiers(handles.diceDrink, String(i))}`}
            onClick={() => onPick(goal)}
          >
            {goal === USUAL && (
              <span className={handles.diceDrinkTag}>O de costume</span>
            )}
            <Image
              src={drink.src}
              alt=""
              width={drink.width}
              height={drink.height}
              unoptimized
              loading="eager"
              draggable={false}
              className={handles.diceDrinkArt}
            />
            <span className={handles.diceDrinkText}>
              <strong className={handles.diceDrinkPoints}>
                {formatPoints(goal)}
              </strong>
              <span className={handles.diceDrinkName}>{name}</span>
              <span className={handles.diceDrinkTurns}>{turns}</span>
            </span>
          </button>
        ))}

        <button
          type="button"
          className={`${handles.diceCorner} ${applyModifiers(handles.diceCorner, 'rules')}`}
          onClick={onRules}
        >
          <BookBookmarkIcon width={14} height={16} />
          Regras
        </button>
        <PhysicsSwitch
          on={physics}
          onChange={onPhysicsChange}
          onAsk={onPhysicsAsk}
        />
        <VoiceSwitch />
        <MusicBox />
      </div>
    </div>
  );
};

export default Goals;
