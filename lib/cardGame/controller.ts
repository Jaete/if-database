import { chooseAction } from './bot';
import { applyAction, createMatch } from './engine';
import { getLegal } from './legal';
import type { ILegal } from './legal';
import { describeEvent } from './logText';
import { opponentOf } from './rules';
import type {
  ICtx,
  IDeckEntry,
  IFrame,
  IMatchState,
  IMatchView,
  TAction,
  TEvent,
  TPlayerId,
  TReason,
} from './types';
import { viewFor } from './view';

/*
 * Drives one human against the bot, playing the engine's frames over time.
 * No React: subscribe/getSnapshot fit useSyncExternalStore.
 */

export interface IClock {
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
}

/** A `TAction` without `player`: the controller always acts for the human. */
export type TPlayerAction = TAction extends infer A
  ? A extends TAction
    ? Omit<A, 'player'>
    : never
  : never;

export type TDispatchResult =
  | { ok: true }
  | { ok: false; reason: TReason | 'busy' };

export interface ILogEntry {
  id: number;
  text: string;
}

export interface ISnapshot {
  /** What to draw right now (mid-animation: the state after `event`). */
  view: IMatchView;
  /** null while busy or once the match is over. */
  legal: ILegal | null;
  /** Event being animated; the rival's drawn card has `defId: ''`. */
  event: TEvent | null;
  /** Increases with every animated event, so equal events can be told apart. */
  eventId: number;
  log: ILogEntry[];
  /** Animating or waiting for the bot: only skip and concede work. */
  busy: boolean;
  seed: number;
  /** Increases on rematch. */
  matchId: number;
}

export interface IControllerOptions {
  ctx: ICtx;
  /** The bot's list, and the human's when `humanDeck` is absent. */
  deck: IDeckEntry[];
  humanDeck?: IDeckEntry[];
  seed: number;
  human?: TPlayerId;
  clock?: IClock;
  /** How long each event stays on screen, in ms. */
  delayFor?: (event: TEvent) => number;
  /** Pause before each bot action, in ms. */
  botDelay?: number;
  opponentName?: string;
}

export interface IController {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => ISnapshot;
  dispatch: (action: TPlayerAction) => TDispatchResult;
  /** Ends the current animation, or makes a thinking bot act at once. */
  skip: () => void;
  rematch: (seed: number) => void;
  /** Stops timers and drops listeners; subscribing again resumes. */
  dispose: () => void;
}

const DELAYS: Partial<Record<TEvent['type'], number>> = {
  matchStarted: 600,
  mulliganTaken: 500,
  handKept: 300,
  turnStarted: 700,
  cardDrawn: 200,
  attackersDeclared: 800,
  blockersDeclared: 800,
  cardCast: 800,
  turnEnded: 200,
  matchEnded: 900,
};

const DEFAULT_DELAY = 500;

const DEFAULT_CLOCK: IClock = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) =>
    globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export const createController = ({
  ctx,
  deck,
  humanDeck,
  seed: firstSeed,
  human = 'p1',
  clock = DEFAULT_CLOCK,
  delayFor = (event) => DELAYS[event.type] ?? DEFAULT_DELAY,
  botDelay = 700,
  opponentName,
}: IControllerOptions): IController => {
  const rival = opponentOf(human);
  const matchCtx: ICtx = { ...ctx, recordFrames: true };
  const listeners = new Set<() => void>();

  let state: IMatchState;
  let frames: IFrame[] = [];
  let seed = firstSeed;
  let matchId = 0;
  let serial = 0;
  let log: ILogEntry[] = [];
  let snapshot: ISnapshot;
  // The single thing scheduled next; kept while paused.
  let pending: { delay: number; run: () => void } | null = null;
  let timer: { handle: unknown } | null = null;

  const disarm = () => {
    if (timer) clock.clearTimeout(timer.handle);
    timer = null;
  };

  const arm = () => {
    if (timer || !pending || !listeners.size) return;
    const { delay, run } = pending;
    timer = {
      handle: clock.setTimeout(() => {
        timer = null;
        pending = null;
        run();
      }, delay),
    };
  };

  const schedule = (delay: number, run: () => void) => {
    disarm();
    pending = { delay, run };
    arm();
  };

  const publish = (shown: IMatchState, event: TEvent | null, busy: boolean) => {
    const view = viewFor(shown, human);
    snapshot = {
      view,
      legal:
        busy || view.awaiting.kind === 'over'
          ? null
          : getLegal(ctx, view, human),
      event,
      eventId: serial,
      log,
      busy,
      seed,
      matchId,
    };
    [...listeners].forEach((listener) => listener());
  };

  const record = (event: TEvent): TEvent => {
    serial++;
    const shown: TEvent =
      event.type === 'cardDrawn' && event.player !== human
        ? { ...event, defId: '' }
        : event;
    const text = describeEvent(event, {
      cards: ctx.cards,
      viewer: human,
      opponentName,
    });
    if (text) log = [...log, { id: serial, text }];
    return shown;
  };

  const botToAct = () =>
    state.awaiting.kind !== 'over' && state.awaiting.player === rival;

  /** Frames are over: show the real state and hand over to whoever is next. */
  const rest = () => {
    disarm();
    pending = null;
    const bot = botToAct();
    if (bot) schedule(botDelay, actBot);
    publish(state, null, bot);
  };

  const step = () => {
    const frame = frames.shift();
    if (!frame) return rest();
    const event = record(frame.event);
    schedule(delayFor(frame.event), step);
    publish(frame.state, event, true);
  };

  const apply = (action: TAction): TReason | null => {
    const result = applyAction(matchCtx, state, action);
    if (!result.ok) return result.reason;
    disarm();
    pending = null;
    state = result.state;
    frames = [...result.frames];
    step();
    return null;
  };

  const actBot = () => {
    const action = chooseAction(ctx, viewFor(state, rival));
    if (!action) return;
    const reason = apply(action);
    if (reason) throw new Error(`Bot chose an illegal action: ${reason}`);
  };

  /** Logs whatever was not animated yet. */
  const flush = () => {
    frames.splice(0).forEach((frame) => record(frame.event));
  };

  const start = (nextSeed: number) => {
    disarm();
    pending = null;
    seed = nextSeed;
    matchId++;
    log = [];
    const match = createMatch(matchCtx, {
      seed,
      deck,
      decks: humanDeck && { [human]: humanDeck },
    });
    state = match.state;
    frames = [...match.frames];
    step();
  };

  start(firstSeed);

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      arm();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) disarm();
      };
    },
    getSnapshot: () => snapshot,
    dispatch: (body) => {
      const action = { ...body, player: human } as TAction;
      // Conceding cuts the animation short; everything else waits for it.
      if (snapshot.busy) {
        if (action.type !== 'concede') return { ok: false, reason: 'busy' };
        if (state.awaiting.kind !== 'over') flush();
      }
      const reason = apply(action);
      return reason ? { ok: false, reason } : { ok: true };
    },
    skip: () => {
      if (frames.length || (snapshot.busy && !botToAct())) {
        flush();
        rest();
      } else if (snapshot.busy) {
        // Either the last frame is on screen or the bot is thinking.
        if (snapshot.event) rest();
        else actBot();
      }
    },
    rematch: start,
    dispose: () => {
      disarm();
      listeners.clear();
    },
  };
};
