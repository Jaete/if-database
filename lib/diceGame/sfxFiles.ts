// The dice table's optional effect files. Pure.
import { AUDIO_URL } from '../tavernMusic';

/** `sfx/dados/<name>.wav` or `.mp3`; a missing one keeps the current sound. */
export const DICE_SFX = [
  'chacoalhar',
  'bater-dado',
  'bater-mesa',
  'virar',
  'separar',
  'sino',
  'estouro',
  'seis',
  'vitoria',
  'derrota',
] as const;

export type TDiceSfx = (typeof DICE_SFX)[number];

export type TDiceSfxUrls = Partial<Record<TDiceSfx, string>>;

/** Built from the folder listing, so a missing file is never requested. */
export const toDiceSfx = (files: readonly string[]): TDiceSfxUrls => {
  const urls: TDiceSfxUrls = {};
  for (const name of DICE_SFX) {
    // wav first: it has no encoder padding before the hit.
    const file = [`${name}.wav`, `${name}.mp3`].find((f) => files.includes(f));
    if (file) urls[name] = `${AUDIO_URL}/sfx/dados/${file}`;
  }
  return urls;
};
