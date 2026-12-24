// The table's optional audio files. Pure: the names, what each one stands in
// for, and which of them are actually on disk.
import type { SoundId } from '../sheetSounds';
import type { TEvent, TPlayerId } from './types';

export const AUDIO_URL = '/taverna/audio';
export const MUSIC_FILE = 'musica.mp3';
export const MUSIC_PREF_KEY = 'ifdb-taverna-musica';

/** `sfx/<name>.mp3` → the synthesized sound used while the file is missing. */
export const SFX_FALLBACK = {
  comprar: 'pageTurn',
  descartar: 'crumple',
  mana: 'spark',
  carta: 'paperSlide',
  criatura: 'stampLight',
  ataque: 'metal',
  bloqueio: 'cloth',
  dano: 'knock',
  cura: 'arcaneUp',
  morte: 'candle',
  'sua-vez': 'smallBell',
  'fim-turno': 'dieBell',
  vitoria: 'fanfare',
  derrota: 'distantBell',
} as const satisfies Record<string, SoundId>;

export type TSfxName = keyof typeof SFX_FALLBACK;

export interface IAudioManifest {
  /** URL of the background music, or null without the file. */
  music: string | null;
  /** URL of each custom effect that exists. */
  sfx: Partial<Record<TSfxName, string>>;
}

export const NO_AUDIO: IAudioManifest = { music: null, sfx: {} };

/** Built from the folder listings, so a missing file is never requested. */
export const toAudioManifest = (
  rootFiles: readonly string[],
  sfxFiles: readonly string[]
): IAudioManifest => {
  const present = new Set(sfxFiles);
  const sfx: IAudioManifest['sfx'] = {};
  for (const name of Object.keys(SFX_FALLBACK) as TSfxName[]) {
    if (present.has(`${name}.mp3`)) sfx[name] = `${AUDIO_URL}/sfx/${name}.mp3`;
  }
  return {
    music: rootFiles.includes(MUSIC_FILE) ? `${AUDIO_URL}/${MUSIC_FILE}` : null,
    sfx,
  };
};

export const sfxFor = (event: TEvent, human: TPlayerId): TSfxName | null => {
  switch (event.type) {
    case 'cardDrawn':
      return 'comprar';
    case 'mulliganTaken':
    case 'cardDiscarded':
      return 'descartar';
    case 'resourcePlayed':
      return 'mana';
    case 'cardCast':
      return 'carta';
    case 'creatureEntered':
      return 'criatura';
    case 'attackersDeclared':
      return 'ataque';
    case 'blockersDeclared':
      return 'bloqueio';
    case 'damageDealt':
      return 'dano';
    case 'healed':
    case 'buffed':
      return 'cura';
    case 'creatureDied':
      return 'morte';
    case 'turnStarted':
      return event.player === human ? 'sua-vez' : null;
    case 'turnEnded':
      return 'fim-turno';
    case 'matchEnded':
      return event.winner === human ? 'vitoria' : 'derrota';
    default:
      return null;
  }
};

/** Music is on unless the person turned it off. */
export const musicEnabled = (stored: string | null): boolean =>
  stored !== 'off';
