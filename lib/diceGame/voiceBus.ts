/**
 * The meeting point of the running match, the director and the balloon. Kept
 * apart because it must survive a hot reload: editing voiceLines.json makes a
 * new director and screen in development, while the match keeps its old
 * references. Without this it would go on talking to the old director, and no
 * balloon would ever be seen again.
 */
import type { TDiceVoices, TVoiceCue } from './voices';
import type { TVoiceTone } from './voiceLines';

export interface IBalloon {
  id: number;
  text: string;
  tone?: TVoiceTone;
}

let balloon: IBalloon | null = null;
let serial = 0;
const listeners = new Set<() => void>();
let director: {
  cue: (cue: TVoiceCue) => Promise<void> | undefined;
  hush: () => void;
} | null = null;

const setBalloon = (next: IBalloon | null) => {
  balloon = next;
  listeners.forEach((listener) => listener());
};

/** Returns how to take it down. */
export const showBalloon = (text: string, tone?: TVoiceTone) => {
  const id = ++serial;
  setBalloon({ id, text, tone });
  return () => {
    if (balloon?.id === id) setBalloon(null);
  };
};

export const subscribeBalloon = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const getBalloon = () => balloon;

/** The recordings there are and who is at the table, for a new director. */
export const voiceTable: { files: TDiceVoices; seated: string } = {
  files: {},
  seated: '',
};

/** The newest director takes over, silencing the one it replaces. */
export const setVoiceDirector = (next: NonNullable<typeof director>) => {
  director?.hush();
  director = next;
};

export const cueDiceVoice = (cue: TVoiceCue) => director?.cue(cue);
