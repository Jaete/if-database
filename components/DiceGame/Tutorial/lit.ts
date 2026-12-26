import type { ISnapshot } from '@/lib/diceGame/controller';
import { pickAllows } from '@/lib/diceGame/tutorial';
import type { IStep, TStepLight } from '@/lib/diceGame/tutorial';
import type { ILit } from './Spot';

type TPlaces = [wide: ILit, hand: ILit];

const at = (selector: string, pad: number, ring = false): ILit => ({
  selector,
  pad,
  ring,
});

const SHOWN: Record<Exclude<TStepLight, 'late'>, TPlaces> = {
  race: [at('.diceRace', 14), at('.diceLanes', 3)],
  slate: [at('.diceSlate', -6), at('.diceHandSlate', 2)],
  rail: [at('.diceGroove--you', 0), at('.diceHandRail', 2)],
};

/** What stays bright while this step is up, on either table. */
export const litParts = (
  step: IStep,
  { match }: ISnapshot,
  armed: boolean,
  hand: boolean
): ILit[] => {
  const pick = ([wide, phone]: TPlaces) => (hand ? phone : wide);
  const lit: ILit[] = [
    pick([at('.diceSlip', 4), at('.diceHandSlip', 2)]),
    pick([at('.diceRivalWindow', -10), at('.diceHandRoom', -2)]),
    at('.diceDie--bad .diceDieWhy', 3),
  ];

  match.dice.forEach(({ id, value, where }) => {
    if (where !== 'felt') return;
    const asked = armed && !!step.pick && pickAllows(step.pick, match, id);
    const marked =
      match.selected.includes(id) ||
      (!!step.show?.includes('late') && value === step.late);
    if (!asked && !marked) return;
    lit.push({
      selector: `.diceDie:nth-child(${id + 1} of .diceDie)`,
      shape: 'die',
      ring: asked,
      pad: hand ? 10 : 16,
    });
  });

  if (step.do === 'roll') {
    lit.push(
      at('.diceCup', 6),
      pick([
        at('.diceCupLabel', 5, true),
        at('.diceHandPlace:nth-child(2) .diceHandPlate', 3, true),
      ])
    );
  }
  if (step.do === 'bank') {
    lit.push(
      pick([at('.diceBellArt', 4), at('.diceHandBellArt', 0)]),
      pick([
        at('.diceBellLabel', 5, true),
        at('.diceHandBell .diceHandPlate', 3, true),
      ])
    );
  }
  if (step.do === 'next') lit.push(at('.diceTutorNext', 4));
  step.show?.forEach((part) => {
    if (part !== 'late') lit.push(pick(SHOWN[part]));
  });
  return lit;
};
