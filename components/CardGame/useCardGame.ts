'use client';

import { useCallback, useState, useSyncExternalStore } from 'react';
import { CARDS, DECK } from '@/lib/cardGame/cards/placeholder';
import { createController } from '@/lib/cardGame/controller';
import type { IController, ISnapshot } from '@/lib/cardGame/controller';
import { RULES } from '@/lib/cardGame/rules';
import type { IDeckEntry } from '@/lib/cardGame/types';
import { armSounds } from '@/lib/sheetSounds';

export const newSeed = (): number =>
  crypto.getRandomValues(new Int32Array(1))[0];

const noSubscribe = () => () => {};
const noSnapshot = (): ISnapshot | null => null;

/** The match controller, created on the "Jogar" click (never during render). */
export const useCardGame = () => {
  const [controller, setController] = useState<IController | null>(null);
  const snapshot = useSyncExternalStore<ISnapshot | null>(
    controller?.subscribe ?? noSubscribe,
    controller?.getSnapshot ?? noSnapshot,
    noSnapshot
  );

  const start = useCallback((humanDeck: IDeckEntry[]) => {
    armSounds();
    setController(
      createController({
        ctx: { cards: CARDS, rules: RULES },
        deck: DECK,
        humanDeck,
        seed: newSeed(),
      })
    );
  }, []);

  return { controller, snapshot, start };
};
