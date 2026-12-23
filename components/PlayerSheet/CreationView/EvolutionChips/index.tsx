'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { EvolutionBonus } from '@/lib/crossEvolution';
import { ATTRIBUTES } from '@/lib/creation';
import { ATTRIBUTE_LABELS } from '@/lib/levelUp';
import CreationViewHandles from '../handles';

interface IProps {
  bonus: EvolutionBonus;
  unarmedDice?: string;
}

/** What an evolution adds, as chips: "FOR +3", "soco 1d6 + FOR". */
const EvolutionChips = ({ bonus, unarmedDice }: IProps) => {
  const handles = useCssHandles(CreationViewHandles);
  return (
    <span className={handles.crChips}>
      {ATTRIBUTES.filter((key) => bonus[key]).map((key) => (
        <span key={key} className={handles.crChip}>
          {ATTRIBUTE_LABELS[key][0]} +{bonus[key]}
        </span>
      ))}
      {unarmedDice && (
        <span className={handles.crChip}>soco {unarmedDice} + FOR</span>
      )}
    </span>
  );
};

export default EvolutionChips;
