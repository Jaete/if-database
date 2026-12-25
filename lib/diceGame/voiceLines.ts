/**
 * What is written in each speech balloon. The texts live in `voiceLines.json`:
 * by opponent slug, then moment; the n-th entry goes with the recording
 * `<moment>-n`.
 */
import lines from './voiceLines.json';
import type { TVoiceMoment } from './voices';

export const VOICE_TONES = ['grito', 'sussurro'] as const;

export type TVoiceTone = (typeof VOICE_TONES)[number];

export interface IVoiceLine {
  text: string;
  /** Absent for plain speech. */
  tone?: TVoiceTone;
}

export type TDiceLines = Partial<Record<TVoiceMoment, IVoiceLine[]>>;

export const DICE_LINES = lines as Record<string, TDiceLines>;
