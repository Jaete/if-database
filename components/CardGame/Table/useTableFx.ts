'use client';

import { useEffect, useState } from 'react';
import { sfxFor, type TSfxName } from '@/lib/cardGame/audio';
import { CARDS } from '@/lib/cardGame/cards/placeholder';
import type { IController } from '@/lib/cardGame/controller';
import type { TEvent, TPlayerId } from '@/lib/cardGame/types';
import {
  CANDLE_POINT,
  DECK_POINT,
  HUMAN,
  pointOf,
  tablePlaces,
  type TPoint,
} from '../layout';
import type { ITableEffect } from '../Effects';

export type TPulse = 'bell' | 'dagger' | 'hit-p1' | 'hit-p2';

const PULSE_MS = 900;
const EFFECT_MS: Record<ITableEffect['kind'], number> = {
  damage: 1000,
  heal: 1000,
  bolt: 600,
};

const bolt = (
  event: Extract<TEvent, { type: 'cardCast' }>,
  pointFor: (iid: string) => TPoint
): Omit<Extract<ITableEffect, { kind: 'bolt' }>, 'id'> | null => {
  const card = CARDS[event.defId];
  if (card.type !== 'spell') return null;
  const effect = card.onCast?.[0];
  const good =
    effect?.kind === 'heal' ||
    effect?.kind === 'draw' ||
    effect?.kind === 'buff';
  let to: TPoint;
  if (event.target?.type === 'creature') to = pointFor(event.target.iid);
  else if (event.target) to = CANDLE_POINT[event.target.player];
  else if (effect?.kind === 'draw') to = DECK_POINT[event.player];
  else to = CANDLE_POINT[event.player];
  return { kind: 'bolt', from: [800, 395], to, good };
};

/** Sounds and short-lived flourishes, one per animated event. */
export const useTableFx = (
  controller: IController,
  playSfx: (name: TSfxName) => void
) => {
  const [effects, setEffects] = useState<ITableEffect[]>([]);
  const [pulses, setPulses] = useState<Partial<Record<TPulse, number>>>({});

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const later = (ms: number, run: () => void) => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        run();
      }, ms);
      timers.add(timer);
    };
    let seen = controller.getSnapshot().eventId;

    const pulse = (name: TPulse, id: number) => {
      setPulses((all) => ({ ...all, [name]: id }));
      later(PULSE_MS, () =>
        setPulses((all) =>
          all[name] === id ? { ...all, [name]: undefined } : all
        )
      );
    };
    const add = (effect: ITableEffect) => {
      setEffects((all) => [...all, effect]);
      later(EFFECT_MS[effect.kind], () =>
        setEffects((all) => all.filter((item) => item.id !== effect.id))
      );
    };

    const unsubscribe = controller.subscribe(() => {
      const { event, eventId, view } = controller.getSnapshot();
      if (!event || eventId === seen) return;
      seen = eventId;
      const sound = sfxFor(event, HUMAN);
      if (sound) playSfx(sound);

      const places = tablePlaces(view);
      const pointFor = (iid: string) => pointOf(places, iid) ?? [800, 395];
      const hit = (player: TPlayerId) => pulse(`hit-${player}`, eventId);

      if (event.type === 'turnEnded') pulse('bell', eventId);
      if (event.type === 'attackersDeclared') pulse('dagger', eventId);
      if (event.type === 'damageDealt' || event.type === 'healed') {
        const { target } = event;
        const at: TPoint =
          target.type === 'player'
            ? CANDLE_POINT[target.player]
            : pointFor(target.iid);
        add({
          id: eventId,
          kind: event.type === 'healed' ? 'heal' : 'damage',
          at,
          amount: event.amount,
        });
        if (event.type === 'damageDealt' && target.type === 'player') {
          hit(target.player);
        }
      }
      if (event.type === 'cardCast') {
        const flight = bolt(event, pointFor);
        if (flight) add({ id: eventId, ...flight });
      }
    });

    return () => {
      unsubscribe();
      timers.forEach(clearTimeout);
    };
  }, [controller, playSfx]);

  return { effects, pulses };
};
