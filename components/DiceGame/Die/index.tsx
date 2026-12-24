'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { DiceFaceIcon } from '../../Icons';
import DieHandles from './handles';

interface IProps {
  attach: (el: HTMLElement | null) => void;
  label: string;
  live: boolean;
  selected: boolean;
  /** Selected but scoring nothing. */
  bad: boolean;
  dead: boolean;
  onClick: () => void;
}

// Where each face (1 to 6) sits on the cube.
const SIDES = [
  '',
  'rotateX(-90deg)',
  'rotateY(90deg)',
  'rotateY(-90deg)',
  'rotateX(90deg)',
  'rotateY(180deg)',
];

const Die = (props: IProps) => {
  const { attach, label, live, selected, bad, dead, onClick } = props;
  const handles = useCssHandles(DieHandles);
  const block = handles.diceDie;
  const classes = [
    block,
    live && applyModifiers(block, 'live'),
    selected && applyModifiers(block, 'selected'),
    bad && applyModifiers(block, 'bad'),
    dead && applyModifiers(block, 'dead'),
  ];

  // No `style` here: the stage owns it.
  return (
    <button
      ref={attach}
      type="button"
      className={classes.filter(Boolean).join(' ')}
      tabIndex={live ? 0 : -1}
      aria-pressed={selected}
      aria-label={label}
      onClick={onClick}
    >
      <span className={handles.diceDieRing} />
      <span className={handles.diceDieShadow} data-part="shadow" />
      <span className={handles.diceDieCube} data-part="cube">
        {SIDES.map((side, i) => (
          <span key={i}>
            <i
              className={handles.diceDieCore}
              style={{ transform: `${side} translateZ(35.5px)` }}
            />
            <i
              className={handles.diceDieSide}
              style={{ transform: `${side} translateZ(37px)` }}
            >
              <DiceFaceIcon value={i + 1} variant="side" />
            </i>
          </span>
        ))}
      </span>
      <span className={handles.diceDieWhy}>não pontua</span>
    </button>
  );
};

export default Die;
