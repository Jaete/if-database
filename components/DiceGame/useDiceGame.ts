'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { createController } from '@/lib/diceGame/controller';
import { primeDiceAudio } from '@/lib/diceGame/audio';
import { cueDiceVoice } from '@/lib/diceGame/voiceBus';
import { armSounds } from '@/lib/sheetSounds';
import {
  getPhysicsPref,
  getServerPhysicsPref,
  setPhysicsPref,
  subscribePhysicsPref,
} from './physicsPref';
import { createStage } from './stage';

const rollDie = () => {
  // Rejection sampling keeps the six faces equally likely.
  const buffer = new Uint32Array(1);
  do crypto.getRandomValues(buffer);
  while (buffer[0] >= 4294967292);
  return (buffer[0] % 6) + 1;
};

/** What a scripted table (the tutorial) replaces. */
export interface IGameScript {
  rollDie: () => number;
  random: () => number;
}

/** A script also brings silent rivals and switches the physics off. */
const createGame = (script?: IGameScript) => {
  const stage = createStage();
  const controller = createController({
    director: stage.director,
    clock: {
      now: () => performance.now(),
      setTimeout: (fn, ms) => window.setTimeout(fn, ms),
      clearTimeout: (handle) => window.clearTimeout(handle as number),
    },
    rollDie: script?.rollDie ?? rollDie,
    random: script?.random,
    voice: script ? undefined : cueDiceVoice,
    pace: () =>
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.7 : 1,
  });
  return { stage, controller };
};

export const useDiceGame = (script?: IGameScript) => {
  const [{ stage, controller }] = useState(() => createGame(script));
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot
  );
  const physics = useSyncExternalStore(
    subscribePhysicsPref,
    getPhysicsPref,
    getServerPhysicsPref
  );
  const [cupCount, setCupCount] = useState(6);
  const [held, setHeld] = useState(false);
  const [refusals, setRefusals] = useState(0);

  useEffect(() => {
    stage.onCupCount(setCupCount);
    const move = (e: PointerEvent) => stage.move(e.clientX, e.clientY);
    const release = () => {
      stage.release();
      setHeld(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', release);
      controller.dispose();
    };
  }, [stage, controller]);

  // A script decides the faces, so the preference is left alone and unused.
  const scripted = !!script;
  useEffect(() => {
    stage.setPhysics(physics && !scripted);
  }, [stage, physics, scripted]);

  /** The slip shakes. */
  const nudge = () => {
    stage.director.sound('nope');
    setRefusals((n) => n + 1);
  };

  const refuse = () => {
    const { busy, match } = controller.getSnapshot();
    if (busy || match.active !== 'you') return;
    nudge();
  };

  const start = (goal: number) => {
    armSounds();
    primeDiceAudio();
    controller.start(goal);
  };

  /** `pointer` keeps the cup in the hand until the button is released. */
  const roll = (pointer?: { x: number; y: number }) => {
    // Checked before the hand takes the cup, so a refused throw leaves it free.
    if (!controller.canRoll()) {
      refuse();
      return;
    }
    primeDiceAudio();
    if (pointer) {
      stage.move(pointer.x, pointer.y);
      stage.grab();
      setHeld(true);
    }
    controller.roll();
  };

  const bank = () => {
    if (!controller.bank()) refuse();
  };

  return {
    stage,
    attachTable: stage.attachTable,
    attachCup: stage.attachCup,
    attachDie: stage.attachDie,
    controller,
    snapshot,
    cupCount,
    held,
    refusals,
    nudge,
    start,
    roll,
    bank,
    physics,
    setPhysics: setPhysicsPref,
  };
};
