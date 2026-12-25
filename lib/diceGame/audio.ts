/**
 * Sounds of the dice on their own AudioContext, played the instant they are
 * asked for: synthesised impacts, or the optional files decoded beforehand.
 * They follow the "Eventos" switch and volume of the sheet sounds.
 */
import {
  getSoundSettings,
  GROUP_VOLUME,
  MASTER_VOLUME,
} from '@/lib/sheetSounds';
import type { TDiceSfx, TDiceSfxUrls } from './sfxFiles';

export type TImpactSound = 'clack' | 'knock';

let ctx: AudioContext | null = null;
let master: GainNode;
const buffers = {} as Record<TImpactSound, AudioBuffer[]>;
const last = {} as Record<TImpactSound, number>;
const samples: Partial<Record<TDiceSfx, AudioBuffer>> = {};
const requested = new Set<string>();

const FILE_OF: Record<TImpactSound, TDiceSfx> = {
  clack: 'bater-dado',
  knock: 'bater-mesa',
};

/** Null when the file cannot be read. Needs no gesture. */
export const decodeSound = async (url: string): Promise<AudioBuffer | null> => {
  if (typeof window === 'undefined' || !window.OfflineAudioContext) return null;
  try {
    const response = await fetch(url);
    if (!response.ok) return null;
    const decoder = new OfflineAudioContext(1, 1, 44100);
    return await decoder.decodeAudioData(await response.arrayBuffer());
  } catch {
    return null;
  }
};

/** Offline decoding needs no gesture, so the files are ready for the first. */
export const loadDiceSfx = (urls: TDiceSfxUrls) => {
  Object.entries(urls).forEach(async ([name, url]) => {
    if (requested.has(url)) return;
    requested.add(url);
    const buffer = await decodeSound(url);
    // Unreadable: the current sound stays.
    if (buffer) samples[name as TDiceSfx] = buffer;
  });
};

export const hasDiceSfx = (name: TDiceSfx) => !!samples[name];

const start = (buffer: AudioBuffer, gain: number, rate: number) => {
  const source = ctx!.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;
  const level = ctx!.createGain();
  level.gain.value = gain;
  source.connect(level);
  level.connect(master);
  source.start();
  return source;
};

/** Returns how to stop it; null before the first gesture. */
export const playBuffer = (
  buffer: AudioBuffer,
  gain: number,
  onEnd?: () => void
) => {
  if (!ctx) return null;
  if (ctx.state === 'suspended') void ctx.resume();
  const source = start(buffer, gain, 1);
  source.onended = () => onEnd?.();
  return () => {
    source.onended = null;
    source.stop();
  };
};

/** False without the file, so the caller plays what it always did. */
export const playDiceSfx = (name: TDiceSfx, gain = 1, rate = 1) => {
  const buffer = samples[name];
  if (!buffer || !ctx) return false;
  if (getSoundSettings().evt) {
    if (ctx.state === 'suspended') void ctx.resume();
    start(buffer, gain, rate);
  }
  return true;
};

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
  const take = samples[FILE_OF[sound]];
  start(
    take ?? buffers[sound][Math.floor(Math.random() * 3)],
    Math.max(0.08, Math.min(1, strength)),
    // A recording is shifted less than the synthesised takes.
    take ? 0.94 + Math.random() * 0.12 : 0.9 + Math.random() * 0.2
  );
};
