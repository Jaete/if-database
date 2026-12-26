import { useEffect, useLayoutEffect, useRef } from 'react';
import type { IController, ISnapshot } from '@/lib/diceGame/controller';
import type { IStage } from './stage';

/**
 * Back on the wide table: what rested goes back to its places, and what was
 * still moving once it stops.
 */
export const useWideRelayout = (
  hand: boolean,
  stage: IStage,
  controller: IController,
  snapshot: ISnapshot
) => {
  const wasHand = useRef(false);
  const unsettled = useRef(false);

  useLayoutEffect(() => {
    if (!hand && wasHand.current) {
      const now = controller.getSnapshot();
      unsettled.current = now.busy;
      stage.relayout(now.match);
    }
    wasHand.current = hand;
  }, [hand, stage, controller]);

  // The phase too: after a bust the dice rest while the match is still busy.
  useEffect(() => {
    if (hand || !unsettled.current) return;
    unsettled.current = snapshot.busy;
    stage.relayout(controller.getSnapshot().match);
  }, [hand, snapshot.busy, snapshot.match.phase, stage, controller]);
};
