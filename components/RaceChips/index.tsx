'use client';

import type { IAbilityChip } from '@/lib/raceAbilityChips';
import { ATTR_NAME } from '@/lib/raceView';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import RaceChipsHandles from './handles';
import '@/styles/components/raceChips.scss';

interface IProps {
  chips: IAbilityChip[];
  label?: string;
}

/** Os chips de incremento de atributo ("CON +2", "+1 em 2 à escolha"). */
const RaceChips = ({ chips, label = 'Incremento de atributo' }: IProps) => {
  const handles = useCssHandles(RaceChipsHandles);
  if (chips.length === 0) return null;

  return (
    <div className={handles.raceChips} role="group" aria-label={label}>
      {chips.map((chip) => (
        <span
          key={chip.label}
          className={`${handles.raceChip}${
            chip.kind === 'free'
              ? ` ${applyModifiers(handles.raceChip, 'free')}`
              : ''
          }`}
        >
          {chip.kind === 'fixed' && /^[A-ZÇ]{3} [+-]\d+$/.test(chip.label) ? (
            <>
              <abbr title={ATTR_NAME[chip.label.slice(0, 3)]}>
                {chip.label.slice(0, 3)}
              </abbr>
              <b>{chip.label.slice(4)}</b>
            </>
          ) : (
            chip.label
          )}
        </span>
      ))}
    </div>
  );
};

export default RaceChips;
