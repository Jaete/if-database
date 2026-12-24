/** Farkle scoring and the bot's decisions. Pure: no React, DOM or randomness. */

export type TRuleKey =
  | 's1'
  | 's5'
  | 't1'
  | 't'
  | 'more'
  | 'r15'
  | 'r26'
  | 'r16';

export interface IGroup {
  key: TRuleKey;
  name: string;
  values: number[];
  points: number;
}

export interface IScore {
  groups: IGroup[];
  points: number;
}

export interface IOption extends IScore {
  /** Positions of the used values in the list given to `subsets`. */
  indexes: number[];
}

const KIND: Record<number, string> = {
  3: 'Trinca',
  4: 'Quadra',
  5: 'Quina',
  6: 'Sena',
};
const COUNT = ['', 'um', 'dois'];
const SEQUENCES = [
  [1, 6, 1500, 'r16', 'Sequência de 1 a 6'],
  [1, 5, 500, 'r15', 'Sequência de 1 a 5'],
  [2, 6, 750, 'r26', 'Sequência de 2 a 6'],
] as const;

/** Groups without sequences; null when some die scores nothing. */
const plainGroups = (counts: number[]): IGroup[] | null => {
  const groups: IGroup[] = [];
  for (let v = 1; v <= 6; v++) {
    const n = counts[v];
    if (!n) continue;
    const values = Array<number>(n).fill(v);
    if (n >= 3) {
      groups.push({
        key: n > 3 ? 'more' : v === 1 ? 't1' : 't',
        values,
        name: `${KIND[n]} de ${v}`,
        points: (v === 1 ? 1000 : v * 100) * 2 ** (n - 3),
      });
    } else if (v === 1 || v === 5) {
      groups.push({
        key: v === 1 ? 's1' : 's5',
        values,
        name: `${COUNT[n]} ${v}`,
        points: n * (v === 1 ? 100 : 50),
      });
    } else return null;
  }
  return groups;
};

const sum = (groups: IGroup[]) => groups.reduce((n, g) => n + g.points, 0);

/** Best way to use ALL the given values; null when some die scores nothing. */
export const scoreAll = (values: number[]): IScore | null => {
  if (!values.length) return null;
  const counts = [0, 0, 0, 0, 0, 0, 0];
  values.forEach((v) => counts[v]++);
  const options = [plainGroups(counts)];

  for (const [from, to, points, key, name] of SEQUENCES) {
    const left = [...counts];
    let fits = true;
    for (let v = from; v <= to; v++) if (--left[v] < 0) fits = false;
    if (!fits) continue;
    const rest = plainGroups(left);
    if (!rest) continue;
    const run = Array.from({ length: to - from + 1 }, (_, i) => from + i);
    options.push([{ key, name, points, values: run }, ...rest]);
  }

  const best = options
    .filter((o): o is IGroup[] => o !== null)
    .sort((a, b) => sum(b) - sum(a))[0];
  return best ? { groups: best, points: sum(best) } : null;
};

/** Every legal set-aside of a throw. */
export const subsets = (values: number[]): IOption[] => {
  const out: IOption[] = [];
  for (let mask = 1; mask < 1 << values.length; mask++) {
    const indexes = values.map((_, i) => i).filter((i) => (mask >> i) & 1);
    const score = scoreAll(indexes.map((i) => values[i]));
    if (score) out.push({ indexes, ...score });
  }
  return out;
};

export const anyScore = (values: number[]) => subsets(values).length > 0;

// By number of dice to throw; 0 left means all six again.
const BUST = [0.031, 0.667, 0.444, 0.278, 0.157, 0.077, 0.031];
const GAIN = [380, 80, 110, 150, 210, 280, 380];

const worth = (turn: number, left: number) =>
  (1 - BUST[left]) * (turn + GAIN[left]);

export const botPick = (values: number[], turn: number): IOption | undefined =>
  subsets(values)
    .map((option) => {
      const total = turn + option.points;
      const left = values.length - option.indexes.length;
      return { option, value: Math.max(total, worth(total, left)) };
    })
    .sort((a, b) => b.value - a.value || b.option.points - a.option.points)[0]
    ?.option;

export const botBanks = (
  turn: number,
  left: number,
  mine: number,
  theirs: number,
  goal: number
) => {
  if (mine + turn >= goal) return true;
  const greed = theirs >= goal * 0.88 ? 1.5 : 1;
  return (
    turn >= worth(turn, left) * greed ||
    (turn >= 300 && left > 0 && left < 3 && greed === 1)
  );
};
