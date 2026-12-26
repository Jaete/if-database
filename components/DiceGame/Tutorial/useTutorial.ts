/** The guided match: the script, the step it is on and what it lets through. */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  announced,
  lessonDice,
  lessonMatch,
  lessonStart,
  pickAllows,
  pickDone,
  stepDue,
  STEPS,
  TUTOR,
  TUTOR_WORDS,
} from '@/lib/diceGame/tutorial';
import { createTutorVoice } from '@/lib/diceGame/tutorVoice';
import { showBalloon } from '@/lib/diceGame/voiceBus';
import { armSounds } from '@/lib/sheetSounds';
import { useDiceGame } from '../useDiceGame';

/** The least a line stays before the next one may replace it. */
const readingFloor = (text: string) => Math.min(1500, 400 + text.length * 22);

const createScript = () => {
  let queue: number[] = [];
  return {
    deal: (dice: number[]) => {
      queue = [...dice];
    },
    rollDie: () => {
      const value = queue.shift();
      if (!value) throw new Error('The tutorial script ran out of dice');
      return value;
    },
    /** Osric never wavers. */
    random: () => 0.5,
  };
};

export const useTutorial = (touch: boolean) => {
  const [script] = useState(createScript);
  const table = useDiceGame(script);
  const { controller, snapshot, nudge } = table;
  const [voice] = useState(() => createTutorVoice(TUTOR.slug));
  const [at, setAt] = useState(0);
  /** The step whose line is up. */
  const [shown, setShown] = useState(-1);
  /** The previous line is over: the next may start. */
  const [free, setFree] = useState(true);
  /** Counts restarts, so a repeated lesson announces itself again. */
  const [round, setRound] = useState(0);
  const [ledger, setLedger] = useState(false);
  const [sheet, setSheet] = useState(false);
  const hideRef = useRef<(() => void) | null>(null);
  const tokenRef = useRef(0);

  const step = STEPS[at];
  const { match, busy, screen } = snapshot;
  const due = stepDue(step.do, snapshot);
  const armed = due && shown === at;

  /** Silences the line and takes its balloon down. */
  const silence = useCallback(() => {
    tokenRef.current++;
    voice.stop();
    hideRef.current?.();
    hideRef.current = null;
  }, [voice]);

  useEffect(() => {
    if (!due || !free || shown === at) return;
    const timer = window.setTimeout(() => {
      const { text, tone } = TUTOR_WORDS.steps[at];
      const token = ++tokenRef.current;
      hideRef.current?.();
      hideRef.current = showBalloon(text, tone);
      setShown(at);
      setFree(false);
      const floor = new Promise((done) =>
        window.setTimeout(done, readingFloor(text))
      );
      void Promise.all([floor, voice.play(at + 1)]).then(() => {
        if (token === tokenRef.current) setFree(true);
      });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [due, free, shown, at, voice]);

  // Osric's own turn moves on by itself, and waits for the line being said.
  useEffect(
    () =>
      controller.subscribe(() => {
        if (!announced(controller.getSnapshot())) return;
        setAt((i) => (STEPS[i].do === 'auto' ? i + 1 : i));
      }),
    [controller]
  );

  // The table waits for "Continuar" and while the rules are open.
  const holding = (step.do === 'next' && due) || ledger || sheet;
  useEffect(() => {
    if (!holding) return;
    controller.pause();
    return () => controller.resume();
  }, [holding, controller]);

  const deal = useCallback(
    (lesson: number) => {
      script.deal(lessonDice(lesson));
      controller.load(lessonMatch(lesson));
    },
    [script, controller]
  );

  useEffect(() => {
    voice.preload();
    const unwatch = voice.watch();
    controller.sit(TUTOR);
    deal(0);
    return () => {
      unwatch();
      silence();
    };
  }, [voice, controller, deal, silence]);

  /** The player moved on: only then is a line cut short. */
  const hush = () => {
    silence();
    setShown(-1);
    setFree(true);
  };

  const advance = () => {
    hush();
    setAt((i) => Math.min(STEPS.length - 1, i + 1));
  };

  const restart = (lesson: number) => {
    hush();
    setAt(lessonStart(lesson));
    setRound((n) => n + 1);
    setLedger(false);
    setSheet(false);
    deal(lesson);
  };

  const toggle = (id: number) => {
    const { match: now } = controller.getSnapshot();
    if (!armed || !step.pick || !pickAllows(step.pick, now, id)) {
      nudge();
      return;
    }
    controller.toggle(id);
    if (pickDone(step.pick, controller.getSnapshot().match)) advance();
  };

  const roll = (pointer?: { x: number; y: number }) => {
    if (!armed || step.do !== 'roll' || !controller.canRoll()) {
      nudge();
      return;
    }
    armSounds();
    table.roll(pointer);
    advance();
  };

  const bank = () => {
    if (!armed || step.do !== 'bank' || !controller.bank()) {
      nudge();
      return;
    }
    advance();
  };

  /** The slip tells the move to make once Osric has spoken. */
  const acting = ['roll', 'pick', 'bank'].includes(step.do);
  const mine = !busy && match.active === 'you';
  const slip =
    screen === 'play' && acting && mine
      ? armed
        ? (TUTOR_WORDS.steps[at].slip ?? '').replace(
            '{press}',
            touch ? 'Toque' : 'Clique'
          )
        : ''
      : null;

  return {
    ...table,
    at,
    step,
    armed,
    round,
    /** Overrides the hint of the table; null leaves it. */
    slip,
    ledger,
    setLedger,
    sheet,
    setSheet,
    toggle,
    roll,
    bank,
    advance,
    restart,
  };
};
