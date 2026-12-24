'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { ICurveColumn } from '@/lib/cardGame/deck/stats';
import AbacusHandles from './handles';

const RODS = 8;
const ROD_GAP = 29;
const rodX = (index: number) => 23.5 + index * ROD_GAP;

interface IProps {
  curve: ICurveColumn[];
  /** The cost the binder is filtered by. */
  cost?: number;
  onPick: (cost: number | undefined) => void;
}

/** Mana curve: one rod per cost, one bead per card. */
const Abacus = ({ curve, cost, onPick }: IProps) => {
  const handles = useCssHandles(AbacusHandles);
  // Anything dearer than the last rod is strung on it.
  const rods = curve.slice(0, RODS).map((column) => ({ ...column }));
  curve.slice(RODS).forEach((column) => {
    rods[RODS - 1].creatures += column.creatures;
    rods[RODS - 1].spells += column.spells;
  });
  const top = Math.max(8, ...rods.map((r) => r.creatures + r.spells));
  const height = Math.min(17, 146 / top);
  const half = height / 2 - 0.6;

  return (
    <div className={handles.deckBuilderAbacus}>
      <svg
        className={handles.deckBuilderAbacusArt}
        viewBox="0 0 250 200"
        width="250"
        height="200"
        aria-hidden="true"
      >
        <rect x="1" y="2" width="248" height="196" rx="7" fill="#6d4d31" />
        <rect x="9" y="11" width="232" height="156" rx="3" fill="#20140b" />
        <path
          d="M4 4h242"
          stroke="#e4bd83"
          strokeOpacity=".4"
          strokeWidth="2"
        />
        {rods.map((rod, index) => {
          const x = rodX(index);
          return (
            <g key={rod.cost}>
              <path d={`M${x} 12V166`} stroke="#d9c194" strokeWidth="2.5" />
              {Array.from({ length: rod.creatures + rod.spells }, (_, bead) => {
                const y = 166 - (bead + 0.5) * height;
                return bead < rod.creatures ? (
                  <g key={bead}>
                    <ellipse cx={x} cy={y} rx="11.5" ry={half} fill="#8c2f22" />
                    <ellipse
                      cx={x - 3.5}
                      cy={y - height * 0.18}
                      rx="4"
                      ry={height * 0.13}
                      fill="#d98a6c"
                    />
                  </g>
                ) : (
                  <path
                    key={bead}
                    d={`M${x - 11.5} ${y}l5-${half}h13l5 ${half}-5 ${half}h-13z`}
                    fill="#6c9ba6"
                  />
                );
              })}
              <text x={x} y="189" textAnchor="middle">
                {rod.cost}
              </text>
            </g>
          );
        })}
      </svg>
      {rods.map((rod, index) => {
        const creatures = `${rod.creatures} ${
          rod.creatures === 1 ? 'criatura' : 'criaturas'
        }`;
        const spells = `${rod.spells} ${
          rod.spells === 1 ? 'feitiço' : 'feitiços'
        }`;
        return (
          <button
            key={rod.cost}
            type="button"
            className={handles.deckBuilderAbacusRod}
            style={{ left: rodX(index) - 14.5 }}
            title={`${creatures} e ${spells} de custo ${rod.cost}`}
            aria-label={`Custo ${rod.cost}: ${creatures}, ${spells}. Filtrar o fichário`}
            aria-pressed={cost === rod.cost}
            onClick={() => onPick(cost === rod.cost ? undefined : rod.cost)}
          />
        );
      })}
      <p className={handles.deckBuilderAbacusKey}>
        <i className={handles.deckBuilderAbacusBead} /> criatura
        <i
          className={`${handles.deckBuilderAbacusBead} ${handles.deckBuilderAbacusBead}--spell`}
        />{' '}
        feitiço, por custo
      </p>
    </div>
  );
};

export default Abacus;
