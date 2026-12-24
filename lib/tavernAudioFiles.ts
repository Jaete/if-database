// Server only: which of the tavern's optional audio files exist right now.
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { toAudioManifest, type IAudioManifest } from './cardGame/audio';

const filesIn = async (dir: string): Promise<string[]> => {
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    return entries.filter((e) => e.isFile()).map((e) => e.name);
  } catch {
    return [];
  }
};

export const getTavernAudio = async (): Promise<IAudioManifest> => {
  const root = path.join(process.cwd(), 'public', 'taverna', 'audio');
  const [music, sfx] = await Promise.all([
    filesIn(root),
    filesIn(path.join(root, 'sfx')),
  ]);
  return toAudioManifest(music, sfx);
};
