/**
 * Impact sounds of the dice, synthesised on their own AudioContext and played
 * the instant they are asked for. They follow the "Eventos" switch and volume
 * of the sheet sounds.
 */
import {
  getSoundSettings,
  GROUP_VOLUME,
  MASTER_VOLUME,
} from '@/lib/sheetSounds';

export type TImpactSound = 'clack' | 'knock';

let ctx: AudioContext | null = null;
let master: GainNode;
const buffers = {} as Record<TImpactSound, AudioBuffer[]>;
const last = {} as Record<TImpactSound, number>;

/** A burst of noise plus a ringing body; starts on the very first sample. */
const render = (
  c: AudioContext,
  seconds: number,
  body: number,
  decay: number,
  grit: number
) => {
  const buffer = c.createBuffer(
    1,
    Math.floor(c.sampleRate * seconds),
    c.sampleRate
  );
  const data = buffer.getChannelData(0);
  let low = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / c.sampleRate;
    low += (Math.random() * 2 - 1 - low) * 0.55;
    data[i] =
      low * grit * Math.exp(-t * decay * 3) +
      Math.sin(2 * Math.PI * body * t) * 0.5 * Math.exp(-t * decay) +
      Math.sin(2 * Math.PI * body * 2.3 * t) * 0.2 * Math.exp(-t * decay * 1.8);
  }
  return buffer;
};

/** Call from a user gesture: the context is born running and ready. */
export const primeDiceAudio = () => {
  if (typeof window === 'undefined' || !window.AudioContext) return;
  if (!ctx) {
    const c = new AudioContext({ latencyHint: 'interactive' });
    ctx = c;
    master = c.createGain();
    master.gain.value = MASTER_VOLUME * GROUP_VOLUME.evt;
    master.connect(c.destination);
    // Die against die (bright) and die on wood (deep), three takes of each.
    buffers.clack = [2100, 2500, 2900].map((f) => render(c, 0.05, f, 130, 0.9));
    buffers.knock = [210, 260, 320].map((f) => render(c, 0.14, f, 45, 0.7));
  }
  if (ctx.state === 'suspended') void ctx.resume();
};

/** `strength` from 0 to 1. */
export const playImpact = (sound: TImpactSound, strength: number) => {
  if (!ctx || ctx.state !== 'running' || !getSoundSettings().evt) return;
  const now = ctx.currentTime;
  if (now - (last[sound] ?? -1) < 0.022) return;
  last[sound] = now;
  const source = ctx.createBufferSource();
  source.buffer = buffers[sound][Math.floor(Math.random() * 3)];
  source.playbackRate.value = 0.9 + Math.random() * 0.2;
  const gain = ctx.createGain();
  gain.gain.value = Math.max(0.08, Math.min(1, strength));
  source.connect(gain);
  gain.connect(master);
  source.start();
};
