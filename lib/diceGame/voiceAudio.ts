/**
 * Plays the opponents' lines on the dice AudioContext, under the voice switch
 * and the "Eventos" switch and volume, with the tavern music lowered while someone speaks. The
 * speech balloon is shown from here too, with or without sound.
 */
import { getSoundSettings, subscribeSoundSettings } from '@/lib/sheetSounds';
import { tavernMusic } from '@/lib/tavernMusic';
import { decodeSound, playBuffer } from './audio';
import { setVoiceDirector, showBalloon, voiceTable } from './voiceBus';
import { getVoicePref, subscribeVoicePref } from './voicePref';
import { createVoiceDirector } from './voices';
import type { TDiceVoices } from './voices';
import { DICE_LINES } from './voiceLines';

/** Over the dice, so speech is understood with the music on. */
const LINE_GAIN = 1.6;

const buffers = new Map<string, AudioBuffer>();
const requested = new Set<string>();

const director = createVoiceDirector({
  balloon: showBalloon,
  wait: (ms, done) => {
    const handle = window.setTimeout(done, ms);
    return () => window.clearTimeout(handle);
  },
  line: (url, onEnd) => {
    const buffer = buffers.get(url);
    if (!buffer || !getVoicePref() || !getSoundSettings().evt) return null;
    const stop = playBuffer(buffer, LINE_GAIN, () => {
      tavernMusic.duck(false);
      onEnd();
    });
    if (!stop) return null;
    tavernMusic.duck(true);
    return {
      ms: buffer.duration * 1000,
      stop: () => {
        stop();
        tavernMusic.duck(false);
      },
    };
  },
  effect: (url) => {
    const buffer = buffers.get(url);
    if (!buffer || !getSoundSettings().evt) return null;
    return playBuffer(buffer, 1);
  },
});

/** Only the voice of whoever is at the table is downloaded. */
const load = () => {
  const set = voiceTable.files[voiceTable.seated];
  director.seat(set, DICE_LINES[voiceTable.seated]);
  if (!set) return;
  const urls = Object.values(set.lines).flatMap((takes) =>
    Object.values(takes)
  );
  if (set.punch) urls.push(set.punch);
  urls.forEach(async (url) => {
    if (requested.has(url)) return;
    requested.add(url);
    const buffer = await decodeSound(url);
    if (buffer) buffers.set(url, buffer);
  });
};

export const setDiceVoices = (next: TDiceVoices) => {
  voiceTable.files = next;
  load();
};

export const seatDiceVoice = (slug: string) => {
  voiceTable.seated = slug;
  load();
};

setVoiceDirector(director);
// After a hot reload the match is already going.
load();

subscribeSoundSettings(() => {
  if (!getSoundSettings().evt) director.mute();
});

subscribeVoicePref(() => {
  if (!getVoicePref()) director.muteLines();
});
