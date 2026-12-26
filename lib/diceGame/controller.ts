/**
 * Drives one human against the bot. No React and no DOM: time comes from the
 * injected clock and every movement on the table from the injected director.
 */
import {
  bankTurn,
  canBank,
  canRoll,
  closeTurn,
  createMatch,
  feltDice,
  gatherDice,
  passTurn,
  selection,
  setAside,
  throwDice,
  toggleDie,
} from './engine';
import type { IMatch, TSide } from './engine';
import { capitalize, HOODED, theFoe } from './opponents';
import type { IOpponent } from './opponents';
import { botBanks, botPick } from './rules';
import type { TDiceStyle } from './rules';
import { formatPoints, groupList } from './text';
import { asideMoments, bankMoments, riskMoment } from './voices';
import type { TVoiceCue, TVoiceMoment } from './voices';

export interface IClock {
  now: () => number;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

interface ITimer {
  fn: () => void;
  /** Milliseconds still to wait; updated when the match pauses. */
  left: number;
  due: number;
  handle: unknown;
}

export type TDiceSound =
  | 'select'
  | 'pour'
  | 'bank'
  | 'bust'
  | 'win'
  | 'lose'
  /** All six dice scored. */
  | 'six'
  | 'turn'
  | 'nope';

export interface IDirector {
  /** Puts dice and cup where a fresh match has them. */
  reset: (match: IMatch) => void;
  /** Drops whatever is moving. */
  cancel: () => void;
  setRate: (rate: number) => void;
  select: (id: number, on: boolean) => void;
  /** `match` already holds the new rail; `moved` just left the felt. */
  aside: (match: IMatch, moved: number[]) => Promise<void>;
  gather: (side: TSide, ids: number[]) => Promise<void>;
  /**
   * Resolves when the cup may be turned over; keeps shaking while `until` is
   * pending.
   */
  shake: (side: TSide, until?: Promise<void>) => Promise<void>;
  /**
   * Resolves with the faces that ended up when the table itself decides them
   * (simulated dice); with nothing when it only showed the given values.
   */
  pour: (
    side: TSide,
    dice: { id: number; value: number }[]
  ) => Promise<number[] | void>;
  cupHome: (side: TSide) => Promise<void>;
  sound: (name: TDiceSound) => void;
}

export interface ISnapshot {
  screen: 'goal' | 'play';
  match: IMatch;
  /** Who sits across the table. */
  foe: IOpponent;
  busy: boolean;
  /** Overrides the hint on the slip. */
  note: string | null;
  /** The opponent's turn was sped up. */
  hurried: boolean;
  /** Non zero while the "all six scored" ribbon is up. */
  ribbon: number;
  /** Points just banked, floating over the peg board. */
  gain: { id: number; side: TSide; points: number } | null;
  /** Increases every time the bell rings. */
  bell: number;
  /** The end of match bill is on the table. */
  bill: boolean;
}

export interface IControllerOptions {
  director: IDirector;
  clock: IClock;
  /** 1 to 6. */
  rollDie: () => number;
  /** Multiplies every pause (reduced motion). */
  pace?: () => number;
  /** How the opponent takes risks; the house way when absent. */
  style?: TDiceStyle;
  /** 0 to 1; varies the decisions of a styled opponent. */
  random?: () => number;
  /**
   * What the opponent may comment on. A returned promise holds the throw
   * until it settles; nothing else is ever awaited.
   */
  voice?: (cue: TVoiceCue) => Promise<void> | void;
}

export type IController = ReturnType<typeof createController>;

const DEFAULT_GOAL = 4000;
const STOP = Symbol('stop');

export const createController = ({
  director,
  clock,
  rollDie,
  pace = () => 1,
  style,
  random = Math.random,
  voice = () => {},
}: IControllerOptions) => {
  let foe: IOpponent = { ...HOODED, style };
  let run = 0;
  let rate = 1;
  let serial = 0;
  let fullShown = false;
  /** The last throw was a single die, and it scored. */
  let lastDieHit = false;
  /** The six dice of this throw were already commented. */
  let sixSaid = false;
  const timers = new Set<ITimer>();
  const listeners = new Set<() => void>();
  // While true, no timer runs: the opponent waits at its next pause point.
  let paused = false;

  const idle = (screen: ISnapshot['screen'], match: IMatch): ISnapshot => ({
    screen,
    match,
    foe,
    busy: false,
    note: null,
    hurried: false,
    ribbon: 0,
    gain: null,
    bell: 0,
    bill: false,
  });

  let state = idle('goal', createMatch(DEFAULT_GOAL));

  const set = (patch: Partial<ISnapshot>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };

  const arm = (timer: ITimer) => {
    timer.due = clock.now() + timer.left;
    timer.handle = clock.setTimeout(() => {
      timers.delete(timer);
      timer.fn();
    }, timer.left);
  };

  const later = (ms: number, fn: () => void) => {
    const timer: ITimer = { fn, left: ms, due: 0, handle: undefined };
    timers.add(timer);
    if (!paused) arm(timer);
  };

  /** Only a live match has something to hold: no match, no pause. */
  const live = () => state.screen === 'play' && !state.bill;

  /** Waits for `promise`, abandoning the flow if the match changed. */
  const guard = async <T>(promise: Promise<T>) => {
    const mine = run;
    const result = await promise;
    if (mine !== run) throw STOP;
    return result;
  };

  const sleep = (ms: number) =>
    guard(new Promise<void>((done) => later(ms * rate * pace(), () => done())));

  const act = async (flow: () => Promise<unknown>) => {
    if (state.busy) return;
    set({ busy: true });
    const mine = run;
    try {
      await flow();
      if (mine === run) set({ busy: false });
    } catch (error) {
      // A cancelled flow may also surface as the director's own rejection.
      if (error !== STOP && mine === run) throw error;
    }
  };

  const say = (...moments: TVoiceMoment[]) =>
    moments.length ? voice({ type: 'say', moments }) : undefined;

  const ribbon = () => {
    const id = ++serial;
    director.sound('six');
    set({ ribbon: id });
    later(1950, () => state.ribbon === id && set({ ribbon: 0 }));
  };

  /** `rolling`: the rest is about to be thrown, not banked. */
  const commit = async (rolling = false) => {
    const moved = state.match.selected;
    const picked = selection(state.match);
    const match = setAside(state.match);
    if (match === state.match) return;
    // The opponent's own picks are commented as they are announced.
    if (match.active === 'you') {
      const left = feltDice(match).length;
      // The dare about to be said is worth more than this remark.
      if (!rolling || !riskMoment('you', match.turn, left, match.score)) {
        say(...asideMoments('you', picked, left));
      }
    }
    director.sound('select');
    set({ match });
    await guard(director.aside(match, moved));
  };

  /** false when the throw busted (the turn is already over). */
  const roll = async (): Promise<boolean> => {
    const side = state.match.active;
    fullShown = false;
    sixSaid = false;
    set({ ribbon: 0, note: side === 'you' ? null : state.note });
    if (state.match.selected.length) await commit(true);

    const back = state.match.dice.filter((d) => d.where !== 'cup');
    const match = gatherDice(state.match);
    const ids = back
      .filter((d) => match.dice[d.id].where === 'cup')
      .map((d) => d.id);
    set({ match });
    await guard(director.gather(side, ids));
    const { turn, score, dice } = state.match;
    const inCup = dice.filter((d) => d.where === 'cup').length;
    const risk = riskMoment(side, turn, inCup, score);
    const talk = say(
      ...(risk ? [risk] : []),
      ...(side === 'opp' ? (['chacoalhando'] as const) : [])
    );
    await guard(director.shake(side, talk || undefined));
    if (talk) await guard(talk);

    // Drawn only now, as the cup turns: shaking changes nothing.
    const thrown = state.match.dice.filter((d) => d.where === 'cup');
    const values = thrown.map(() => rollDie());
    director.sound('pour');
    const landed = await guard(
      director.pour(
        side,
        thrown.map((d, i) => ({ id: d.id, value: values[i] }))
      )
    );
    const next = throwDice(state.match, landed || values);
    set({ match: next });
    voice({ type: 'thrown' });
    lastDieHit = thrown.length === 1 && next.phase !== 'bust';
    if (lastDieHit) {
      say(side === 'you' ? 'voce-um-dado-acertou' : 'um-dado-acertou');
    }
    if (next.phase !== 'bust') return true;
    await bust(thrown.length);
    return false;
  };

  const bust = async (thrown: number) => {
    const { active, lost } = state.match;
    const points = formatPoints(lost);
    const note =
      active === 'you'
        ? lost
          ? `Nada pontua. Você perde os ${points} pontos do turno.`
          : 'Nada pontua. A vez passa.'
        : lost
          ? `Nada pontua. ${capitalize(theFoe(foe))} perde ${points} pontos.`
          : `Nada pontua para ${theFoe(foe)}.`;
    director.sound('bust');
    const line = active === 'you' ? 'voce-estouro' : 'estouro';
    if (thrown < 6) say(line);
    else say(`${line}-seis`, line);
    set({ note });
    await sleep(2500);
    set({ match: closeTurn(state.match) });
    await pass();
  };

  const pass = async () => {
    const side = state.match.active;
    rate = 1;
    director.setRate(rate);
    set({
      hurried: false,
      note:
        side === 'you'
          ? `O copo vai para ${theFoe(foe)}.`
          : 'O copo volta para você.',
    });
    const out = state.match.dice.filter((d) => d.where !== 'cup');
    await guard(
      director.gather(
        side,
        out.map((d) => d.id)
      )
    );
    const match = passTurn(state.match);
    set({ match });
    await guard(director.cupHome(match.active));
    set({ note: null });
    if (match.active === 'opp') await foeTurn();
    else {
      voice({ type: 'turn', side: 'you' });
      director.sound('turn');
    }
  };

  const bank = async () => {
    const side = state.match.active;
    director.sound('bank');
    set({ bell: state.bell + 1, ribbon: 0 });
    await commit();
    const match = bankTurn(state.match);
    const points = match.score[side] - state.match.score[side];
    const id = ++serial;
    set({
      match,
      gain: { id, side, points },
      note: `${side === 'you' ? 'Você' : capitalize(theFoe(foe))} guardou ${formatPoints(points)} pontos.`,
    });
    later(1500, () => state.gain?.id === id && set({ gain: null }));
    if (match.phase !== 'over') {
      say(...bankMoments(side, points, match.score[side], match.goal));
    }
    await sleep(1150);
    if (match.phase !== 'over') return pass();
    await sleep(300);
    director.sound(match.winner === 'you' ? 'win' : 'lose');
    say(match.winner === 'you' ? 'derrota' : 'vitoria');
    set({ bill: true });
  };

  const select = (id: number) => {
    const match = toggleDie(state.match, id);
    if (match === state.match) return false;
    const on = match.selected.includes(id);
    if (!on) fullShown = false;
    director.sound('select');
    director.select(id, on);
    set({ match });
    return true;
  };

  const foeTurn = async () => {
    voice({ type: 'turn', side: 'opp' });
    await sleep(450);
    for (;;) {
      set({
        note: state.match.selected.length
          ? `${capitalize(theFoe(foe))} arrisca o resto…`
          : `${capitalize(theFoe(foe))} chacoalha o copo…`,
      });
      if (!(await roll())) return;
      await sleep(450);
      const felt = feltDice(state.match);
      const table = state.match;
      const pick = botPick(
        felt.map((d) => d.value),
        table.turn,
        {
          style: foe.style,
          mine: table.score.opp,
          theirs: table.score.you,
          goal: table.goal,
        }
      )!;
      for (const index of pick.indexes) {
        select(felt[index].id);
        await sleep(230);
      }
      set({
        note: `${capitalize(theFoe(foe))} separa ${groupList(pick.groups)}: ${formatPoints(pick.points)} pontos.`,
      });
      const left = felt.length - pick.indexes.length;
      const remarks = asideMoments('opp', pick, left);
      // The single die that completed the six was already celebrated.
      say(...remarks.filter((m) => !lastDieHit || m !== 'seis'));
      if (!left) ribbon();
      await sleep(left ? 1250 : 1900);
      const { turn, score, goal } = state.match;
      const banks = botBanks(
        turn + pick.points,
        left,
        score.opp,
        score.you,
        goal,
        foe.style,
        random
      );
      if (banks) return bank();
      // With few dice left, the throw has its own line.
      if (!riskMoment('opp', turn + pick.points, left, score)) say('arriscar');
    }
  };

  const cancelTimers = () => {
    timers.forEach((timer) => clock.clearTimeout(timer.handle));
    timers.clear();
    paused = false;
  };

  const reset = (screen: ISnapshot['screen'], match: IMatch) => {
    run++;
    rate = 1;
    fullShown = false;
    cancelTimers();
    director.cancel();
    director.setRate(rate);
    director.reset(match);
    voice({ type: 'reset' });
    set(idle(screen, match));
  };

  const myMove = () => !state.busy && state.match.active === 'you';

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getSnapshot: () => state,
    /** Changes the opponent; only between matches, on the goal screen. */
    sit: (next: IOpponent) => {
      if (state.screen !== 'goal') return;
      foe = next;
      set({ foe });
    },
    start: (goal: number, first: TSide = 'you') => {
      reset('play', createMatch(goal, first));
      say('sentar');
      if (first === 'opp') void act(foeTurn);
    },
    toGoal: () => reset('goal', createMatch(DEFAULT_GOAL)),
    /**
     * Puts a prepared match on the table (the tutorial's lessons). The
     * opponent starts at once when it is their turn.
     */
    load: (match: IMatch) => {
      reset('play', match);
      if (match.active === 'opp' && match.phase === 'ready') void act(foeTurn);
    },
    /** The loser opens the next match. */
    rematch: () => {
      const { goal, winner } = state.match;
      const first = winner === 'you' ? 'opp' : 'you';
      reset('play', createMatch(goal, first));
      say('sentar');
      if (first === 'opp') void act(foeTurn);
    },
    toggle: (id: number) => {
      if (!myMove() || !select(id)) return;
      const { ok } = selection(state.match);
      const all = state.match.selected.length === feltDice(state.match).length;
      if (ok && all && !fullShown) {
        fullShown = true;
        ribbon();
        // The single die that completed the six was already celebrated.
        if (!sixSaid && !lastDieHit) say('voce-seis');
        sixSaid = true;
      }
    },
    /** Whether `roll` would be accepted right now. Changes nothing. */
    canRoll: () => myMove() && canRoll(state.match),
    /** false when the move is refused. */
    roll: () => {
      if (!myMove() || !canRoll(state.match)) return false;
      void act(roll);
      return true;
    },
    bank: () => {
      if (!myMove() || !canBank(state.match)) return false;
      void act(bank);
      return true;
    },
    hurry: () => {
      if (state.match.active !== 'opp') return;
      rate = 0.35;
      director.setRate(rate);
      set({ hurried: true });
    },
    /**
     * Holds every pending timer, e.g. while the rules are open. A throw
     * already in flight still lands; the flow stops at its next timer.
     * Idempotent, and nothing happens outside a live match.
     */
    pause: () => {
      if (paused || !live()) return;
      paused = true;
      timers.forEach((timer) => {
        clock.clearTimeout(timer.handle);
        timer.left = Math.max(0, timer.due - clock.now());
      });
    },
    /** Lets the held timers run for the time they had left. Idempotent. */
    resume: () => {
      if (!paused) return;
      paused = false;
      timers.forEach(arm);
    },
    dispose: () => {
      run++;
      cancelTimers();
      director.cancel();
      voice({ type: 'reset' });
    },
  };
};
