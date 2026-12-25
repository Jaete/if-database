/**
 * Farkle scoring and the bot's decisions. Pure: no React or DOM; the only
 * randomness is the source a caller injects.
 */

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

export const DICE_STYLES = ['arrojado', 'conservador', 'equilibrado'] as const;

export type TDiceStyle = (typeof DICE_STYLES)[number];

/** Where a styled bot stands when it decides. */
export interface ITable {
  style?: TDiceStyle;
  mine: number;
  theirs: number;
  goal: number;
}

interface IStylePreset {
  /**
   * Weight given to what a bust would lose against what a throw should gain:
   * 1 is the real expected value, below it accepts losing odds.
   */
  caution: number;
  /**
   * How far the score moves that weight, in doublings: heavier when winning,
   * lighter when losing, in full at half the goal apart.
   */
  swing: number;
  /**
   * Goes all or nothing once the opponent's chance of winning on their next
   * turn reaches this.
   */
  allIn: number;
  /**
   * In an all or nothing spot, still keeps every scoring die if that leaves
   * at least this share of the best chance.
   */
  flair: number;
}

const STYLES: Record<TDiceStyle, IStylePreset> = {
  arrojado: { caution: 0.5, swing: 0.6, allIn: 0.5, flair: 2 / 3 },
  conservador: { caution: 2.5, swing: 0.3, allIn: Infinity, flair: Infinity },
  equilibrado: { caution: 1, swing: 1.3, allIn: 0.6, flair: Infinity },
};

/** Each decision moves the caution by up to this fraction, either way. */
const WHIM = 0.15;

/** Points are always multiples of this. */
const STEP = 50;

interface IThrow {
  weight: number;
  /** Set-asides worth considering: [points / STEP, dice to throw next]. */
  picks: [number, number][];
}

const FACTORIAL = [1, 1, 2, 6, 24, 120, 720];

/** Every distinct throw of `size` dice, with its probability. */
const throwsOf = (size: number): IThrow[] => {
  const out: IThrow[] = [];
  const walk = (values: number[], from: number) => {
    if (values.length < size) {
      for (let v = from; v <= 6; v++) walk([...values, v], v);
      return;
    }
    let ways = FACTORIAL[size];
    for (let v = 1; v <= 6; v++) {
      ways /= FACTORIAL[values.filter((value) => value === v).length];
    }
    const best = new Map<number, number>();
    for (const { indexes, points } of subsets(values)) {
      const next = size - indexes.length || 6;
      best.set(next, Math.max(best.get(next) ?? 0, points / STEP));
    }
    out.push({
      weight: ways / 6 ** size,
      picks: [...best].map(([next, points]) => [points, next]),
    });
  };
  walk([], 1);
  return out;
};

let throwTable: IThrow[][] | undefined;
/** chances[points / STEP][dice] */
const chances: number[][] = [Array<number>(7).fill(1)];

/**
 * Chance of adding at least `need` points to the turn by throwing `dice` dice,
 * playing for nothing else.
 */
export const reachChance = (need: number, dice: number) => {
  const target = Math.max(0, Math.ceil(need / STEP));
  throwTable ??= Array.from({ length: 7 }, (_, n) => (n ? throwsOf(n) : []));
  while (chances.length <= target) {
    const points = chances.length;
    chances.push(
      throwTable.map((throws) =>
        throws.reduce(
          (total, { weight, picks }) =>
            total +
            weight *
              picks.reduce(
                (top, [got, next]) =>
                  Math.max(top, chances[Math.max(0, points - got)][next]),
                0
              ),
          0
        )
      )
    );
  }
  return chances[target][dice];
};

const allIn = (style: TDiceStyle, theirs: number, goal: number) => {
  const threshold = STYLES[style].allIn;
  return threshold <= 1 && reachChance(goal - theirs, 6) >= threshold;
};

/** The deficit, in points, that counts as a full one. */
const POINTS_GAP = 1000;

const cautionOf = (
  style: TDiceStyle,
  mine: number,
  theirs: number,
  goal: number
) => {
  const { caution, swing } = STYLES[style];
  const gap = theirs - mine;
  const share = Math.max(-1, Math.min(1, (2 * gap) / goal));
  // Trailing also weighs by its size in points: 1000 behind is a lot even in a
  // long match. Leading stays by share, so a bold one still takes risks ahead.
  const behind =
    gap > 0 ? Math.max(share, Math.min(2, gap / POINTS_GAP)) : share;
  return caution * 2 ** (-swing * behind);
};

/**
 * What to set aside. With no style (the house) only the throw and the turn
 * count; a styled bot also reads the table.
 */
export const botPick = (
  values: number[],
  turn: number,
  table?: ITable
): IOption | undefined => {
  const style = table?.style;
  const options = subsets(values);
  const after = (option: IOption) => values.length - option.indexes.length;
  const ranked = (valueOf: (option: IOption) => number) =>
    options
      .map((option) => ({ option, value: valueOf(option) }))
      .sort(
        (a, b) => b.value - a.value || b.option.points - a.option.points
      )[0];

  if (!table || !style) {
    return ranked((option) => {
      const total = turn + option.points;
      return Math.max(total, worth(total, after(option)));
    })?.option;
  }

  const { mine, theirs, goal } = table;
  const need = goal - mine - turn;
  const winning = options.some((option) => option.points >= need);

  if (winning || allIn(style, theirs, goal)) {
    const chance = (option: IOption) =>
      option.points >= need
        ? 1
        : reachChance(need - option.points, after(option) || 6);
    const best = ranked(chance);
    if (!best || winning) return best?.option;
    const all = options
      .slice()
      .sort(
        (a, b) => b.indexes.length - a.indexes.length || b.points - a.points
      )[0];
    return chance(all) >= best.value * STYLES[style].flair ? all : best.option;
  }

  const caution = cautionOf(style, mine, theirs, goal);
  return ranked((option) => {
    const total = turn + option.points;
    const left = after(option);
    const edge = (1 - BUST[left]) * GAIN[left] - caution * BUST[left] * total;
    return total + Math.max(0, edge);
  })?.option;
};

/** Without a style the bot plays the odds, as the house opponent does. */
export const botBanks = (
  turn: number,
  left: number,
  mine: number,
  theirs: number,
  goal: number,
  style?: TDiceStyle,
  random?: () => number
) => {
  if (mine + turn >= goal) return true;

  if (style) {
    if (allIn(style, theirs, goal)) return false;
    const whim = random ? 1 + WHIM * (2 * random() - 1) : 1;
    const caution = cautionOf(style, mine, theirs, goal) * whim;
    return caution * BUST[left] * turn >= (1 - BUST[left]) * GAIN[left];
  }

  const greed = theirs >= goal * 0.88 ? 1.5 : 1;
  return (
    turn >= worth(turn, left) * greed ||
    (turn >= 300 && left > 0 && left < 3 && greed === 1)
  );
};
