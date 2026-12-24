'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { formatPoints } from '@/lib/diceGame/text';
import { DiceBarrelIcon, DiceMugIcon } from '../../Icons';
import GoalsHandles from './handles';

interface IProps {
  onPick: (goal: number) => void;
}

// `mug` is the size of the mug drawn; the longest goal gets the keg instead.
const GOALS = [
  { goal: 2000, name: 'Um gole', turns: 'cerca de 4 turnos cada', mug: 0.62 },
  {
    goal: 4000,
    name: 'Uma caneca',
    turns: 'cerca de 7 turnos cada',
    mug: 0.86,
  },
  { goal: 8000, name: 'A noite toda', turns: 'cerca de 13 turnos cada' },
];
const USUAL = 4000;

const Goals = ({ onPick }: IProps) => {
  const handles = useCssHandles(GoalsHandles);

  return (
    <>
      <header className={handles.diceSign}>
        <h1 className={handles.diceSignTitle}>Até quanto?</h1>
        <p className={handles.diceSignText}>
          Quem guardar esse tanto de pontos primeiro leva a mesa.
        </p>
      </header>
      {GOALS.map(({ goal, name, turns, mug }, i) => (
        <button
          key={goal}
          type="button"
          className={`${handles.diceDrink}${goal === USUAL ? ` ${applyModifiers(handles.diceDrink, 'usual')}` : ''}`}
          style={{ left: 420 + i * 310 }}
          onClick={() => onPick(goal)}
        >
          <svg
            className={handles.diceDrinkArt}
            viewBox="0 0 270 290"
            aria-hidden="true"
          >
            {mug ? (
              <DiceMugIcon
                x={135 - 120 * mug}
                y={285 - 256 * mug}
                width={240 * mug}
                height={260 * mug}
              />
            ) : (
              <DiceBarrelIcon width={270} height={290} />
            )}
          </svg>
          {goal === USUAL && (
            <span className={handles.diceDrinkTag}>O de costume</span>
          )}
          <span className={handles.diceDrinkText}>
            <strong className={handles.diceDrinkPoints}>
              {formatPoints(goal)}
            </strong>
            <span className={handles.diceDrinkName}>{name}</span>
            <span className={handles.diceDrinkTurns}>{turns}</span>
          </span>
        </button>
      ))}
    </>
  );
};

export default Goals;
