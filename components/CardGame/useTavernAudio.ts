'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  musicEnabled,
  MUSIC_PREF_KEY,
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

const MUSIC_VOLUME = 0.35;

interface IDeck {
  ctx: AudioContext;
  buffers: Map<TSfxName, AudioBuffer>;
}

const storedPref = (): string | null => {
  try {
    return localStorage.getItem(MUSIC_PREF_KEY);
  } catch {
    return null;
  }
};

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
 * Background music and effects of the table. `start` must run inside the
 * "Jogar" click, or the browser refuses to play.
 */
export const useTavernAudio = (manifest: IAudioManifest) => {
  const deck = useRef<IDeck | null>(null);
  const music = useRef<HTMLAudioElement | null>(null);
  const [musicOn, setMusicOn] = useState(true);
  const [musicBroken, setMusicBroken] = useState(false);

  const playMusic = useCallback(() => {
    if (!manifest.music) return;
    if (!music.current) {
      const element = new Audio(manifest.music);
      element.loop = true;
      element.volume = MUSIC_VOLUME;
      element.onerror = () => setMusicBroken(true);
      music.current = element;
    }
    music.current.play().catch(() => {});
  }, [manifest]);

  const stop = useCallback(() => {
    const element = music.current;
    if (element) {
      element.onerror = null;
      element.pause();
      element.removeAttribute('src');
      element.load();
      music.current = null;
    }
    deck.current?.ctx.close().catch(() => {});
    deck.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const start = useCallback(() => {
    deck.current ??= loadDeck(manifest.sfx);
    deck.current?.ctx.resume().catch(() => {});
    const on = musicEnabled(storedPref());
    setMusicOn(on);
    if (on) playMusic();
  }, [manifest, playMusic]);

  const toggleMusic = useCallback(() => {
    const on = !musicOn;
    setMusicOn(on);
    try {
      localStorage.setItem(MUSIC_PREF_KEY, on ? 'on' : 'off');
    } catch {
      // The choice still holds for this visit.
    }
    if (on) playMusic();
    else music.current?.pause();
  }, [musicOn, playMusic]);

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

  return {
    hasMusic: !!manifest.music && !musicBroken,
    musicOn,
    toggleMusic,
    start,
    stop,
    playSfx,
  };
};
