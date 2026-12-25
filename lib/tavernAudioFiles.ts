// Server only: which of the tavern's optional audio files exist right now.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { toDiceSfx, type TDiceSfxUrls } from './diceGame/sfxFiles';
import { toDiceVoices, type TDiceVoices } from './diceGame/voices';
import { toAudioManifest, type IAudioManifest } from './cardGame/audio';
import { toMusicTracks, type TMusicTracks } from './tavernMusic';

const filesIn = async (dir: string): Promise<string[]> => {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isFile()).map((e) => e.name);
  } catch {
    return [];
  }
};

const audioRoot = () => path.join(process.cwd(), 'public', 'taverna', 'audio');

/** The effects of the card table. */
export const getTavernAudio = async (): Promise<IAudioManifest> =>
  toAudioManifest(await filesIn(path.join(audioRoot(), 'sfx')));

export const getTavernMusic = async (): Promise<TMusicTracks> =>
  toMusicTracks(await filesIn(audioRoot()));

export const getDiceSfx = async (): Promise<TDiceSfxUrls> =>
  toDiceSfx(await filesIn(path.join(audioRoot(), 'sfx', 'dados')));

/** One folder of lines per opponent slug. */
export const getDiceVoices = async (): Promise<TDiceVoices> => {
  const root = path.join(audioRoot(), 'vozes');
  let slugs: string[] = [];
  try {
    const entries = await readdir(root, { withFileTypes: true });
    slugs = entries.filter((e) => e.isDirectory()).map((e) => e.name);
  } catch {
    // No folder, no voices.
  }
  const folders = await Promise.all(
    slugs.map(async (slug) => [slug, await filesIn(path.join(root, slug))])
  );
  return toDiceVoices(Object.fromEntries(folders));
};
