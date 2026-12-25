'use client';

import { useCallback, useEffect, useRef } from 'react';
import {
  SFX_FALLBACK,
  type IAudioManifest,
  type TSfxName,
} from '@/lib/cardGame/audio';
import {
  getSoundSettings,
  GROUP_VOLUME,
  MASTER_VOLUME,
  sheetSounds,
  soundGroupOf,
} from '@/lib/sheetSounds';

interface IDeck {
  ctx: AudioContext;
  buffers: Map<TSfxName, AudioBuffer>;
}

/** Decodes the custom effects; one that fails keeps its synthesized stand-in. */
const loadDeck = (sfx: IAudioManifest['sfx']): IDeck | null => {
  const files = Object.entries(sfx) as [TSfxName, string][];
  if (!files.length) return null;
  try {
    const deck: IDeck = { ctx: new AudioContext(), buffers: new Map() };
    files.forEach(async ([name, url]) => {
      try {
        const response = await fetch(url);
        if (!response.ok) return;
        const data = await response.arrayBuffer();
        deck.buffers.set(name, await deck.ctx.decodeAudioData(data));
      } catch {
        // Unreadable file or table already closed.
      }
    });
    return deck;
  } catch {
    return null;
  }
};

/**
 * Effects of the table (the music is the tavern's). `start` must run inside the
 * "Jogar" click, or the browser refuses to play.
 */
export const useTavernAudio = (manifest: IAudioManifest) => {
  const deck = useRef<IDeck | null>(null);

  const stop = useCallback(() => {
    deck.current?.ctx.close().catch(() => {});
    deck.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(() => {
    deck.current ??= loadDeck(manifest.sfx);
    deck.current?.ctx.resume().catch(() => {});
  }, [manifest]);

  const playSfx = useCallback((name: TSfxName) => {
    const fallback = SFX_FALLBACK[name];
    const group = soundGroupOf(fallback);
    if (!getSoundSettings()[group]) return;
    const loaded = deck.current;
    const buffer = loaded?.buffers.get(name);
    if (!loaded || !buffer) {
      sheetSounds.play(fallback);
      return;
    }
    const { ctx } = loaded;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const gain = ctx.createGain();
    gain.gain.value = MASTER_VOLUME * GROUP_VOLUME[group];
    gain.connect(ctx.destination);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.start();
  }, []);

  return { start, stop, playSfx };
};
