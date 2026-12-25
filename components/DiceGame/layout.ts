/** Places on the 1600x900 table. */
import type { IKept, TSide } from '@/lib/diceGame/engine';

export const STAGE = { width: 1600, height: 900 };

export type TPoint = [number, number];

/** x, y and scale of the cup at rest. */
export const CUP_REST: Record<TSide, [number, number, number]> = {
  you: [800, 783, 0.88],
  opp: [1100, 82, 0.74],
};

const DIE_STEP = 53;
const GROUP_GAP = 22;
const SHORT_LABEL = 62;
const RAIL_Y: Record<TSide, number> = { you: 598, opp: 184 };

/** Rail spot of each die and the centre of each group, centred on the groove. */
export const railLayout = (kept: IKept[], side: TSide) => {
  const widthOf = (g: IKept) =>
    Math.max(g.ids.length * DIE_STEP, g.ids.length >= 3 ? 0 : SHORT_LABEL);
  const total = kept.reduce((n, g) => n + widthOf(g) + GROUP_GAP, -GROUP_GAP);
  const dice: Record<number, { x: number; y: number }> = {};
  let x = STAGE.width / 2 - total / 2;
  const centers = kept.map((group) => {
    const center = x + widthOf(group) / 2;
    group.ids.forEach((id, i) => {
      dice[id] = {
        x: center + (i - (group.ids.length - 1) / 2) * DIE_STEP,
        y: RAIL_Y[side],
      };
    });
    x += widthOf(group) + GROUP_GAP;
    return center;
  });
  return { dice, centers };
};
