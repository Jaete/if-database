/**
 * One match as plain data. Every step returns a new match, or the same object
 * when the step is not allowed. Dice values come from the caller.
 */
import { anyScore, scoreAll, subsets } from './rules';
import type { IGroup } from './rules';

export type TSide = 'you' | 'opp';

/**
 * ready: the turn starts · roll: dice in the cup · choose: separating ·
 * aside: set aside, waiting to roll or bank · bust · passing: turn closed ·
 * over
 */
export type TPhase =
  | 'ready'
  | 'roll'
  | 'choose'
  | 'aside'
  | 'bust'
  | 'passing'
  | 'over';

export interface IDie {
  id: number;
  value: number;
  where: 'cup' | 'felt' | 'rail';
}

export interface IKept extends IGroup {
  ids: number[];
}

export interface IHistory {
  side: TSide;
  points: number;
  lost: number;
}

export interface IMatch {
  goal: number;
  first: TSide;
  active: TSide;
  score: Record<TSide, number>;
  turn: number;
  dice: IDie[];
  kept: IKept[];
  selected: number[];
  phase: TPhase;
  /** Turn points just lost to a bust. */
  lost: number;
  winner: TSide | null;
  history: IHistory[];
  best: number;
  busts: number;
}

export interface ISelection {
  points: number;
  groups: IGroup[];
  /** Selected dice that score nothing together with the others. */
  bad: number[];
  ok: boolean;
}

export const otherSide = (side: TSide): TSide =>
  side === 'you' ? 'opp' : 'you';

export const createMatch = (goal: number, first: TSide = 'you'): IMatch => ({
  goal,
  first,
  active: first,
  score: { you: 0, opp: 0 },
  turn: 0,
  dice: Array.from({ length: 6 }, (_, id) => ({ id, value: 1, where: 'cup' })),
  kept: [],
  selected: [],
  phase: 'ready',
  lost: 0,
  winner: null,
  history: [],
  best: 0,
  busts: 0,
});

export const feltDice = (match: IMatch) =>
  match.dice.filter((d) => d.where === 'felt');

export const selection = (match: IMatch): ISelection => {
  const dice = match.selected.map((id) => match.dice[id]);
  if (!dice.length) return { points: 0, groups: [], bad: [], ok: false };
  const values = dice.map((d) => d.value);
  const all = scoreAll(values);
  if (all) return { ...all, bad: [], ok: true };
  const best = subsets(values).sort(
    (a, b) => b.indexes.length - a.indexes.length || b.points - a.points
  )[0];
  return {
    points: best?.points ?? 0,
    groups: best?.groups ?? [],
    bad: match.selected.filter((_, i) => !best?.indexes.includes(i)),
    ok: false,
  };
};

export const toggleDie = (match: IMatch, id: number): IMatch => {
  if (match.phase !== 'choose' || match.dice[id]?.where !== 'felt') {
    return match;
  }
  const selected = match.selected.includes(id)
    ? match.selected.filter((other) => other !== id)
    : [...match.selected, id];
  return { ...match, selected };
};

export const canRoll = (match: IMatch) =>
  match.phase === 'ready' || (match.phase === 'choose' && selection(match).ok);

export const canBank = (match: IMatch) =>
  match.phase === 'choose' && selection(match).ok;

/** Moves the (fully scoring) selection to the rail. */
export const setAside = (match: IMatch): IMatch => {
  if (!canBank(match)) return match;
  const { groups, points } = selection(match);
  const pool = match.selected.map((id) => match.dice[id]);
  const kept = groups.map((group) => ({
    ...group,
    ids: group.values.map((value) => {
      const at = pool.findIndex((d) => d.value === value);
      return pool.splice(at, 1)[0].id;
    }),
  }));
  return {
    ...match,
    phase: 'aside',
    turn: match.turn + points,
    kept: [...match.kept, ...kept],
    selected: [],
    dice: match.dice.map((d) =>
      match.selected.includes(d.id) ? { ...d, where: 'rail' } : d
    ),
  };
};

/** Takes the dice to throw back to the cup; all six when all were set aside. */
export const gatherDice = (match: IMatch): IMatch => {
  if (match.phase !== 'ready' && match.phase !== 'aside') return match;
  const all = match.dice.every((d) => d.where === 'rail');
  return {
    ...match,
    phase: 'roll',
    kept: all ? [] : match.kept,
    dice: match.dice.map((d) =>
      all || d.where === 'felt' ? { ...d, where: 'cup' } : d
    ),
  };
};

/** `values` follow the order of the dice in the cup. */
export const throwDice = (match: IMatch, values: number[]): IMatch => {
  if (match.phase !== 'roll') return match;
  let next = 0;
  const dice = match.dice.map(
    (d): IDie =>
      d.where === 'cup' ? { ...d, value: values[next++], where: 'felt' } : d
  );
  if (anyScore(values.slice(0, next))) {
    return { ...match, dice, phase: 'choose' };
  }
  return {
    ...match,
    dice,
    phase: 'bust',
    lost: match.turn,
    busts: match.busts + (match.active === 'you' ? 1 : 0),
    history: [
      ...match.history,
      { side: match.active, points: 0, lost: match.turn },
    ],
  };
};

/** Scores the turn once the selection is on the rail. */
export const bankTurn = (match: IMatch): IMatch => {
  if (match.phase !== 'aside') return match;
  const { active: side, turn: points, goal } = match;
  const score = { ...match.score, [side]: match.score[side] + points };
  const won = score[side] >= goal;
  return {
    ...match,
    score,
    turn: 0,
    phase: won ? 'over' : 'passing',
    winner: won ? side : null,
    history: [...match.history, { side, points, lost: 0 }],
    best: side === 'you' ? Math.max(match.best, points) : match.best,
  };
};

/** Wipes the turn after a bust, before the dice leave the table. */
export const closeTurn = (match: IMatch): IMatch =>
  match.phase === 'bust'
    ? {
        ...match,
        phase: 'passing',
        turn: 0,
        lost: 0,
        kept: [],
        selected: [],
      }
    : match;

export const passTurn = (match: IMatch): IMatch =>
  match.phase === 'passing'
    ? {
        ...match,
        phase: 'ready',
        active: otherSide(match.active),
        kept: [],
        selected: [],
        dice: match.dice.map((d) => ({ ...d, where: 'cup' })),
      }
    : match;
