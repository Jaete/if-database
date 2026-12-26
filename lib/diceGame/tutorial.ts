/**
 * The guided match against Velho Osric: what each lesson deals and what each
 * step asks for. Pure. The words are in `tutorialLines.json`: the n-th step
 * goes with the recording `tutorial-NN`.
 */
import type { ISnapshot } from './controller';
import { createMatch } from './engine';
import type { IMatch, TSide } from './engine';
import { toOpponent } from './opponents';
import words from './tutorialLines.json';
import type { TVoiceTone } from './voiceLines';

export const TUTOR_GOAL = 2000;

export const TUTOR = toOpponent({
  slug: 'velho-osric',
  name: 'Velho Osric',
  personality: 'Fala pouco, espera muito e raramente erra.',
  portrait: '/taverna/rivais/osric.webp',
  diceStyle: 'equilibrado',
});

interface ILesson {
  side: TSide;
  you: number;
  opp: number;
  /** Faces in the order the dice leave the cup, both sides included. */
  dice: number[];
}

export const LESSONS: ILesson[] = [
  { side: 'you', you: 0, opp: 0, dice: [1, 3, 4, 5, 3, 6, 6, 1, 4, 2] },
  { side: 'opp', you: 250, opp: 0, dice: [6, 2, 6, 3, 4, 6] },
  { side: 'you', you: 250, opp: 600, dice: [2, 4, 2, 6, 2, 3, 3, 2, 5, 3, 4] },
  { side: 'opp', you: 250, opp: 600, dice: [3, 1, 4, 2, 5, 3] },
  {
    side: 'you',
    you: 250,
    opp: 1100,
    dice: [4, 1, 4, 4, 1, 4, 5, 2, 6, 3, 2, 4],
  },
];

/**
 * roll, pick, bank: the player's move. auto: watches until Osric separates.
 * next: the table waits for "Continuar". end: the last word.
 */
export type TStepKind = 'roll' | 'pick' | 'bank' | 'auto' | 'next' | 'end';

/** Parts of the table lit besides what the move itself needs. */
export type TStepLight = 'slate' | 'rail' | 'race' | 'late';

export interface IStep {
  /** Index in LESSONS. */
  lesson: number;
  do: TStepKind;
  /** Faces that must end up selected. */
  pick?: number[];
  show?: TStepLight[];
  /** The face that came too late, lit with 'late'. */
  late?: number;
}

const step = (
  lesson: number,
  kind: TStepKind,
  rest: Partial<IStep> = {}
): IStep => ({ lesson, do: kind, ...rest });

const slate: TStepLight[] = ['slate'];

export const STEPS: IStep[] = [
  step(0, 'roll'),
  step(0, 'pick', { pick: [1, 5] }),
  step(0, 'pick', { pick: [1, 5, 4] }),
  step(0, 'pick', { pick: [1, 5], show: slate }),
  step(0, 'roll', { show: slate }),
  step(0, 'pick', { pick: [1], show: ['rail', 'slate'] }),
  step(0, 'bank', { show: slate }),
  step(1, 'auto'),
  step(1, 'next'),
  step(2, 'roll'),
  step(2, 'pick', { pick: [2, 2, 2] }),
  step(2, 'roll'),
  step(2, 'pick', { pick: [5], show: ['rail', 'late'], late: 2 }),
  step(2, 'roll', { show: slate }),
  step(2, 'next', { show: slate }),
  step(2, 'next', { show: ['race'] }),
  step(3, 'auto'),
  step(3, 'next'),
  step(4, 'roll', { show: ['race'] }),
  step(4, 'pick', { pick: [4, 4, 4, 4, 1, 1] }),
  step(4, 'roll', { show: slate }),
  step(4, 'pick', { pick: [2, 3, 4, 5, 6] }),
  step(4, 'bank', { show: ['race', 'slate'] }),
  step(4, 'end'),
];

export interface IStepWords {
  /** Said in the balloon. */
  text: string;
  /** On the slip: what to do. `{press}` is "Clique" or "Toque". */
  slip?: string;
  tone?: TVoiceTone;
}

export const TUTOR_WORDS = words as {
  lessons: string[];
  steps: IStepWords[];
  end: { title: string; sub: string; rows: string[][] };
};

export const lessonStart = (lesson: number) =>
  STEPS.findIndex((s) => s.lesson === lesson);

export const lessonMatch = (lesson: number): IMatch => {
  const { side, you, opp } = LESSONS[lesson];
  return { ...createMatch(TUTOR_GOAL, side), score: { you, opp } };
};

/** The dice from a lesson to the end: the match flows on by itself. */
export const lessonDice = (lesson: number) =>
  LESSONS.slice(lesson).flatMap((l) => l.dice);

/** Osric just said what he is separating. */
export const announced = ({ match, note }: ISnapshot) =>
  match.active === 'opp' && !!note?.includes(' separa ');

/** Whether the table has reached the moment this step talks about. */
export const stepDue = (kind: TStepKind, snapshot: ISnapshot) => {
  const { screen, match, busy, bill } = snapshot;
  if (screen !== 'play') return false;
  const mine = !busy && match.active === 'you';
  switch (kind) {
    case 'end':
      return bill;
    case 'auto':
      return match.active === 'opp';
    case 'next':
      return match.phase === 'bust' || announced(snapshot);
    case 'roll':
      return mine && (match.phase === 'ready' || match.phase === 'choose');
    default:
      return mine && match.phase === 'choose';
  }
};

const count = (list: number[], value: number) =>
  list.filter((v) => v === value).length;

const picked = (match: IMatch) =>
  match.selected.map((id) => match.dice[id].value);

/** Only toggles that lead towards the asked selection are accepted. */
export const pickAllows = (pick: number[], match: IMatch, id: number) => {
  const value = match.dice[id].value;
  const have = count(picked(match), value);
  const want = count(pick, value);
  return match.selected.includes(id) ? have > want : have < want;
};

export const pickDone = (pick: number[], match: IMatch) =>
  [...picked(match)].sort().join() === [...pick].sort().join();
