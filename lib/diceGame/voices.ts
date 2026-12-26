/**
 * The opponents' recorded lines: which files exist, what is worth saying and
 * which single one is heard. Pure: playback and randomness are injected.
 */
import type { TSide } from './engine';
import type { TRuleKey } from './rules';
import type { IVoiceLine, TDiceLines, TVoiceTone } from './voiceLines';
import { AUDIO_URL } from '../tavernMusic';

/** Highest priority first: of simultaneous events only one is said. */
export const VOICE_MOMENTS = [
  'vitoria',
  'derrota',
  // The human busting all six dice; an opponent without it says 'voce-estouro'.
  'voce-estouro-seis',
  'um-dado-acertou',
  'voce-um-dado-acertou',
  'seis',
  'voce-seis',
  'jogada-alta',
  'quase-ganhando',
  // The opponent busting all six dice; without it, 'estouro'.
  'estouro-seis',
  'estouro',
  'sequencia',
  'voce-jogada-alta',
  'voce-estouro',
  'um-dado-perdendo',
  'um-dado-ganhando',
  'voce-um-dado-perdendo',
  'voce-um-dado-ganhando',
  'sentar',
  'guardar',
  'arriscar',
  'chacoalhando',
] as const;

export type TVoiceMoment = (typeof VOICE_MOMENTS)[number];

export interface IVoiceSet {
  /** Recordings by take number. */
  lines: Partial<Record<TVoiceMoment, Record<number, string>>>;
  /** Effect before the opponent's throw, not a line. */
  punch?: string;
  /** The tutorial's narration by line number; heard only there. */
  tutorial?: Record<number, string>;
}

/** By opponent slug. */
export type TDiceVoices = Record<string, IVoiceSet>;

export type TVoiceCue =
  | { type: 'reset' }
  | { type: 'turn'; side: TSide }
  /** The dice are on the felt: the dares about that throw are old news. */
  | { type: 'thrown' }
  | { type: 'say'; moments: TVoiceMoment[] };

export const MAX_TAKES = 6;
export const BIG_PLAY = 1000;
/** "Almost winning": this share of the goal, or less, still missing. */
export const NEAR_GOAL = 0.25;
/** Moments that are not said every time. */
export const VOICE_CHANCE: Partial<Record<TVoiceMoment, number>> = {
  arriscar: 0.35,
  guardar: 0.4,
  chacoalhando: 0.25,
};
/** Turn points that make a throw with few dice a thing to talk about. */
export const RISK_POINTS = 300;
/**
 * A line never interrupts another: one that ranks higher than what is ahead of
 * it waits for its turn, the rest is dropped.
 */
const RANK: Partial<Record<TVoiceMoment, number>> = {
  vitoria: 3,
  derrota: 3,
  // Rare enough to never be dropped.
  'voce-estouro-seis': 3,
  'estouro-seis': 3,
  'um-dado-acertou': 2,
  'voce-um-dado-acertou': 2,
  seis: 2,
  'voce-seis': 2,
  'um-dado-perdendo': 1,
  'um-dado-ganhando': 1,
  'voce-um-dado-perdendo': 1,
  'voce-um-dado-ganhando': 1,
};
/** A bust is worth more than the talk that led up to it. */
const BUSTS: readonly TVoiceMoment[] = ['estouro', 'voce-estouro'];
const LEAD_UP: readonly TVoiceMoment[] = [
  'um-dado-perdendo',
  'um-dado-ganhando',
  'voce-um-dado-perdendo',
  'voce-um-dado-ganhando',
  'arriscar',
  'chacoalhando',
];
/** How many lines may be waiting; past it, the oldest is given up. */
const QUEUE_LIMIT = 3;
/** The top rank waits even behind itself. */
const queues = (next: TVoiceMoment, ahead: TVoiceMoment) =>
  RANK[next] === 3 ||
  (RANK[next] ?? 0) > (RANK[ahead] ?? 0) ||
  (BUSTS.includes(next) && LEAD_UP.includes(ahead));
const ONCE: Partial<Record<TVoiceMoment, 'turn' | 'match'>> = {
  'jogada-alta': 'turn',
  'voce-jogada-alta': 'turn',
  'quase-ganhando': 'match',
  chacoalhando: 'turn',
};
const SEQUENCE_KEYS: readonly TRuleKey[] = ['r15', 'r16', 'r26'];

/** Built from the folder listings, so a missing file is never requested. */
export const toDiceVoices = (
  folders: Record<string, readonly string[]>
): TDiceVoices => {
  const voices: TDiceVoices = {};
  for (const [slug, files] of Object.entries(folders)) {
    if (!/^[a-z0-9-]+$/.test(slug)) continue;
    // wav first: it has no encoder padding before the sound.
    const find = (...names: string[]) => {
      const file = names
        .flatMap((name) => [`${name}.wav`, `${name}.mp3`])
        .find((f) => files.includes(f));
      return file && `${AUDIO_URL}/vozes/${slug}/${file}`;
    };
    const set: IVoiceSet = { lines: {} };
    for (const moment of VOICE_MOMENTS) {
      const takes: Record<number, string> = {};
      for (let n = 1; n <= MAX_TAKES; n++) {
        // "sentar-1" and "sentar-01" are the same take.
        const url = find(`${moment}-${n}`, `${moment}-0${n}`);
        if (url) takes[n] = url;
      }
      if (Object.keys(takes).length) set.lines[moment] = takes;
    }
    const punch = find('soco');
    if (punch) set.punch = punch;
    for (const file of files) {
      const number = /^tutorial-(\d{2})\.(wav|mp3)$/.exec(file)?.[1];
      if (!number) continue;
      set.tutorial ??= {};
      set.tutorial[Number(number)] = find(`tutorial-${number}`)!;
    }
    if (punch || set.tutorial || Object.keys(set.lines).length) {
      voices[slug] = set;
    }
  }
  return voices;
};

/**
 * About to throw few dice with a lot to lose: one for the human, one or two
 * for the opponent. A tie counts as being ahead.
 */
export const riskMoment = (
  side: TSide,
  atRisk: number,
  dice: number,
  score: Record<TSide, number>
): TVoiceMoment | null => {
  const most = side === 'you' ? 1 : 2;
  if (atRisk <= RISK_POINTS || dice < 1 || dice > most) return null;
  const ahead = score[side] >= score[side === 'you' ? 'opp' : 'you'];
  if (side === 'you') {
    return ahead ? 'voce-um-dado-ganhando' : 'voce-um-dado-perdendo';
  }
  return ahead ? 'um-dado-ganhando' : 'um-dado-perdendo';
};

/** What a set-aside is worth saying about. `left` is what stays on the felt. */
export const asideMoments = (
  side: TSide,
  pick: { points: number; groups: { key: TRuleKey }[] },
  left: number
): TVoiceMoment[] => {
  const sequence = pick.groups.some((g) => SEQUENCE_KEYS.includes(g.key));
  const big = pick.points >= BIG_PLAY;
  if (side === 'you') return sequence || big ? ['voce-jogada-alta'] : [];
  const moments: TVoiceMoment[] = [];
  if (!left) moments.push('seis');
  if (big) moments.push('jogada-alta');
  if (sequence) moments.push('sequencia');
  return moments;
};

/** For a bank that does not end the match; `score` already includes it. */
export const bankMoments = (
  side: TSide,
  points: number,
  score: number,
  goal: number
): TVoiceMoment[] => {
  const big = points >= BIG_PLAY;
  if (side === 'you') return big ? ['voce-jogada-alta'] : [];
  const moments: TVoiceMoment[] = ['guardar'];
  if (big) moments.push('jogada-alta');
  if (goal - score <= goal * NEAR_GOAL) moments.push('quase-ganhando');
  return moments;
};

export interface IVoiceOutput {
  /**
   * Starts a sound and returns how to stop it; null when it cannot be heard
   * now. `onEnd` is called when a line finishes by itself; `ms` is how long
   * that should take.
   */
  line: (
    url: string,
    onEnd: () => void
  ) => { stop: () => void; ms: number } | null;
  effect: (url: string) => (() => void) | null;
  /** Puts a speech balloon up and returns how to take it down. */
  balloon: (text: string, tone?: TVoiceTone) => () => void;
  /** Returns how to give up waiting. */
  wait: (ms: number, done: () => void) => () => void;
}

/** How long a balloon stays after its recording. */
export const BALLOON_TAIL = 500;

/**
 * A suspended audio context accepts a sound and never reports its end: past
 * this margin the line is given up, or nothing else would ever be said.
 */
export const STUCK_MARGIN = 1500;

/** How long a balloon with no sound stays: 1.8 to 5 seconds. */
export const readingTime = (text: string) =>
  Math.max(1300, Math.min(4500, 400 + text.length * 55)) + BALLOON_TAIL;

interface ISpeech {
  moment: TVoiceMoment;
  line?: IVoiceLine;
  stopSound: (() => void) | null;
  stopWait: (() => void) | null;
  hide: (() => void) | null;
  /** Releases whoever waits for the recording to be over. */
  heard: (() => void) | null;
}

export const createVoiceDirector = (
  output: IVoiceOutput,
  random: () => number = Math.random
) => {
  let voices: IVoiceSet | undefined;
  let texts: TDiceLines | undefined;
  let speaking: ISpeech | null = null;
  let stopEffect: (() => void) | null = null;
  /** Lines waiting for the one being said, in the order things happened. */
  let queue: TVoiceMoment[] = [];
  const saidTurn = new Set<TVoiceMoment>();
  const saidMatch = new Set<TVoiceMoment>();
  const lastTake = new Map<TVoiceMoment, number>();

  /** Every take that has a recording, a text or both. */
  const takesOf = (moment: TVoiceMoment) => {
    const recorded = Object.keys(voices?.lines[moment] ?? {}).map(Number);
    const written = (texts?.[moment] ?? []).map((_, i) => i + 1);
    return [...new Set([...recorded, ...written])].sort((x, y) => x - y);
  };

  const finish = (speech: ISpeech) => {
    speech.heard?.();
    speech.stopWait?.();
    speech.hide?.();
    if (speaking !== speech) return;
    speaking = null;
    while (queue.length && !speaking) speak(queue.shift()!);
  };

  const cutSpeech = () => {
    if (!speaking) return;
    speaking.stopSound?.();
    finish(speaking);
  };

  const hush = () => {
    queue = [];
    cutSpeech();
    stopEffect?.();
    stopEffect = null;
  };

  const forget = () => {
    hush();
    saidTurn.clear();
    saidMatch.clear();
  };

  /** false when the take drawn can be neither heard nor read. */
  const speak = (moment: TVoiceMoment): boolean => {
    const takes = takesOf(moment);
    const others = takes.filter((take) => take !== lastTake.get(moment));
    const pool = others.length ? others : takes;
    const take = pool[Math.floor(random() * pool.length)];
    const url = voices?.lines[moment]?.[take];
    const line = texts?.[moment]?.[take - 1];
    const speech: ISpeech = {
      moment,
      line,
      stopSound: null,
      stopWait: null,
      hide: null,
      heard: null,
    };
    if (url) {
      const sound = output.line(url, () => {
        speech.stopSound = null;
        speech.heard?.();
        speech.stopWait?.();
        if (!speech.line) finish(speech);
        else {
          speech.stopWait = output.wait(BALLOON_TAIL, () => finish(speech));
        }
      });
      if (sound) {
        speech.stopSound = sound.stop;
        speech.stopWait = output.wait(sound.ms + STUCK_MARGIN, () => {
          speech.stopSound?.();
          finish(speech);
        });
      }
    }
    if (!speech.stopSound && !line) return false;
    speaking = speech;
    if (line) {
      speech.hide = output.balloon(line.text, line.tone);
      if (!speech.stopSound) {
        speech.stopWait = output.wait(readingTime(line.text), () =>
          finish(speech)
        );
      }
    }
    lastTake.set(moment, take);
    if (ONCE[moment] === 'turn') saidTurn.add(moment);
    if (ONCE[moment] === 'match') saidMatch.add(moment);
    return true;
  };

  /**
   * Returns, for the shaking line when it can be heard, a promise of its end:
   * the throw waits for that one alone.
   */
  const say = (moments: TVoiceMoment[]): Promise<void> | undefined => {
    for (const moment of VOICE_MOMENTS) {
      if (!moments.includes(moment)) continue;
      if (!takesOf(moment).length) continue;
      if (saidTurn.has(moment) || saidMatch.has(moment)) continue;
      // Measured against the last in line, which is what it would follow.
      const ahead = queue.at(-1) ?? speaking?.moment;
      if (ahead && !queues(moment, ahead)) continue;
      const chance = VOICE_CHANCE[moment];
      if (chance !== undefined && random() >= chance) continue;
      if (speaking) {
        queue = [...queue, moment].slice(-QUEUE_LIMIT);
        return;
      }
      if (!speak(moment)) continue;
      const speech = speaking as ISpeech | null;
      if (moment !== 'chacoalhando' || !speech?.stopSound) return;
      return new Promise<void>((done) => {
        speech.heard = done;
      });
    }
  };

  /** Silences the line being said; its balloon stays long enough to be read. */
  const muteLines = () => {
    const speech = speaking;
    if (!speech?.stopSound) return;
    speech.stopSound();
    speech.stopSound = null;
    speech.heard?.();
    speech.stopWait?.();
    if (!speech.line) finish(speech);
    else {
      speech.stopWait = output.wait(readingTime(speech.line.text), () =>
        finish(speech)
      );
    }
  };

  return {
    /** Who sits across the table; both undefined for a silent one. */
    seat: (next: IVoiceSet | undefined, lines?: TDiceLines) => {
      if (next === voices && lines === texts) return;
      forget();
      lastTake.clear();
      voices = next;
      texts = lines;
    },
    cue: (cue: TVoiceCue): Promise<void> | undefined => {
      if (cue.type === 'reset') forget();
      else if (cue.type === 'say') return say(cue.moments);
      else if (cue.type === 'thrown') {
        queue = queue.filter((moment) => !LEAD_UP.includes(moment));
      } else {
        saidTurn.clear();
        if (cue.side === 'opp' && voices?.punch) {
          stopEffect = output.effect(voices.punch);
        }
      }
      return undefined;
    },
    /** Drops whatever is being said or waiting, balloon included. */
    hush,
    muteLines,
    /** Silences every sound, the effect included. */
    mute: () => {
      stopEffect?.();
      stopEffect = null;
      muteLines();
    },
  };
};
