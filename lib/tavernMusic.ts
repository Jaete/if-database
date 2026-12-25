/**
 * Background music of the tavern: one player for the whole area, so it carries
 * on between screens and two tracks never sound together.
 */
export type TTavernGame = 'cartas' | 'dados';
export type TTrack = 'taverna' | TTavernGame;

/** URL of each track, or null without the file. */
export type TMusicTracks = Record<TTrack, string | null>;

export const AUDIO_URL = '/taverna/audio';
export const MUSIC_PREF_KEY = 'ifdb-taverna-musica';
export const MUSIC_FILES: Record<TTrack, string> = {
  taverna: 'musica-taverna.mp3',
  cartas: 'musica-cartas.mp3',
  dados: 'musica-dados.mp3',
};
export const MUSIC_VOLUME = 0.35;
/** Share of the volume left while someone at the table speaks. */
export const DUCKED = 0.4;

const NO_TRACKS: TMusicTracks = { taverna: null, cartas: null, dados: null };

/** Built from the folder listing, so a missing file is never requested. */
export const toMusicTracks = (files: readonly string[]): TMusicTracks => {
  const url = (track: TTrack) =>
    files.includes(MUSIC_FILES[track])
      ? `${AUDIO_URL}/${MUSIC_FILES[track]}`
      : null;
  return {
    taverna: url('taverna'),
    cartas: url('cartas'),
    dados: url('dados'),
  };
};

/** Music is on unless the person turned it off. */
export const musicEnabled = (stored: string | null): boolean =>
  stored !== 'off';

export interface IMusicState {
  /** There is a file for what is happening now. */
  available: boolean;
  /** Switched on and already allowed by a gesture. */
  playing: boolean;
}

export const SILENT: IMusicState = { available: false, playing: false };

export interface IMusicElement {
  loop: boolean;
  volume: number;
  currentTime: number;
  readonly paused: boolean;
  onerror: unknown;
  play: () => Promise<void>;
  pause: () => void;
  removeAttribute: (name: string) => void;
  load: () => void;
}

interface IStorage {
  get: () => string | null;
  set: (value: string) => void;
}

export const createTavernMusic = (
  createElement: (url: string) => IMusicElement,
  storage: IStorage
) => {
  let tracks = NO_TRACKS;
  let match: TTavernGame | null = null;
  let enabled = true;
  let unlocked = false;
  let ducked = false;
  let state = SILENT;
  const elements = new Map<string, IMusicElement>();
  const broken = new Set<string>();
  const listeners = new Set<() => void>();

  /** During a match only the game's own track; otherwise the room's. */
  const current = () => {
    const url = tracks[match ?? 'taverna'];
    return url && !broken.has(url) ? url : null;
  };

  const volume = () => MUSIC_VOLUME * (ducked ? DUCKED : 1);

  const publish = () => {
    const available = current() !== null;
    const playing = enabled && unlocked;
    if (state.available === available && state.playing === playing) return;
    state = { available, playing };
    listeners.forEach((listener) => listener());
  };

  const sync = () => {
    const url = enabled && unlocked ? current() : null;
    elements.forEach((element, key) => {
      if (key !== url) element.pause();
    });
    if (url) {
      let element = elements.get(url);
      if (!element) {
        element = createElement(url);
        element.loop = true;
        element.volume = volume();
        element.onerror = () => {
          broken.add(url);
          publish();
        };
        elements.set(url, element);
      }
      // Refused without a gesture: the next one tries again.
      if (element.paused) element.play().catch(() => {});
    }
    publish();
  };

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getState: () => state,
    /** Entering the tavern area. */
    open: (next: TMusicTracks, alreadyActive = false) => {
      tracks = next;
      enabled = musicEnabled(storage.get());
      unlocked ||= alreadyActive;
      sync();
    },
    /** Leaving it: everything stops. */
    close: () => {
      tracks = NO_TRACKS;
      ducked = false;
      elements.forEach((element) => {
        element.onerror = null;
        element.pause();
        element.removeAttribute('src');
        element.load();
      });
      elements.clear();
      publish();
    },
    /** Call from a player gesture. */
    unlock: () => {
      unlocked = true;
      sync();
    },
    duck: (on: boolean) => {
      ducked = on;
      elements.forEach((element) => {
        element.volume = volume();
      });
    },
    /** A game's track starts over on each match. */
    setMatch: (next: TTavernGame | null) => {
      if (next === match) return;
      match = next;
      const url = next && tracks[next];
      const element = url ? elements.get(url) : undefined;
      if (element) element.currentTime = 0;
      sync();
    },
    toggle: () => {
      // Before the first gesture the box is closed: opening it turns music on.
      enabled = unlocked ? !enabled : true;
      unlocked = true;
      storage.set(enabled ? 'on' : 'off');
      sync();
    },
  };
};

export const tavernMusic = createTavernMusic((url) => new Audio(url), {
  get: () => {
    try {
      return localStorage.getItem(MUSIC_PREF_KEY);
    } catch {
      return null;
    }
  },
  set: (value) => {
    try {
      localStorage.setItem(MUSIC_PREF_KEY, value);
    } catch {
      // The choice still holds for this visit.
    }
  },
});
