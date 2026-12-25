import type { IHistory } from '@/lib/diceGame/engine';

/** The match accounts: each turn numbered, with the running total. */
export const historyRows = (history: IHistory[]) => {
  const totals = { you: 0, opp: 0 };
  return history.map((entry, i) => {
    totals[entry.side] += entry.points;
    return { ...entry, turn: i + 1, total: totals[entry.side] };
  });
};
