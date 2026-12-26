/**
 * The tutorial's narration: one recording at a time, on the same context,
 * switches and music ducking as the rivals' lines.
 */
import { getSoundSettings, subscribeSoundSettings } from '@/lib/sheetSounds';
import { tavernMusic } from '@/lib/tavernMusic';
import { decodeSound, playBuffer } from './audio';
import { voiceTable } from './voiceBus';
import { getVoicePref, subscribeVoicePref } from './voicePref';
import { STUCK_MARGIN } from './voices';

const LINE_GAIN = 1.6;
const buffers = new Map<string, Promise<AudioBuffer | null>>();

const buffer = (url: string) => {
  let found = buffers.get(url);
  if (!found) buffers.set(url, (found = decodeSound(url)));
  return found;
};

const audible = () => getVoicePref() && getSoundSettings().evt;

export const createTutorVoice = (slug: string) => {
  let serial = 0;
  /** Ends the line being loaded or heard. */
  let end: (() => void) | null = null;

  const stop = () => {
    serial++;
    end?.();
  };

  return {
    preload: () => {
      Object.values(voiceTable.files[slug]?.tutorial ?? {}).forEach(buffer);
    },
    /**
     * Stops the previous line and plays line `n`. Resolves when it is over, at
     * once without a recording.
     */
    play: (n: number) => {
      stop();
      const url = voiceTable.files[slug]?.tutorial?.[n];
      if (!url) return Promise.resolve();
      const mine = serial;
      return new Promise<void>((resolve) => {
        let silence: (() => void) | null = null;
        let timer = 0;
        const done = () => {
          if (end !== finish) return;
          end = null;
          window.clearTimeout(timer);
          if (silence) tavernMusic.duck(false);
          resolve();
        };
        const finish = () => {
          silence?.();
          done();
        };
        end = finish;
        void buffer(url).then((sound) => {
          if (mine !== serial) return;
          const cut =
            sound && audible() ? playBuffer(sound, LINE_GAIN, done) : null;
          if (!cut) return done();
          silence = cut;
          tavernMusic.duck(true);
          // A suspended context never reports the end.
          timer = window.setTimeout(
            finish,
            sound!.duration * 1000 + STUCK_MARGIN
          );
        });
      });
    },
    stop,
    /** Falls silent when a switch is turned off. Returns how to unsubscribe. */
    watch: () => {
      const check = () => {
        if (!audible()) stop();
      };
      const offSound = subscribeSoundSettings(check);
      const offVoice = subscribeVoicePref(check);
      return () => {
        offSound();
        offVoice();
      };
    },
  };
};
