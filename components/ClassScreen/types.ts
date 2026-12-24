/** What the screen can ask an editor to do. Index -1 adds. */
export interface IScreenEdit {
  overview: () => void;
  /** `null` adds the next level. */
  level: (level: number | null) => void;
  removeLevel: (level: number) => void;
  /** `scope` and `index` are the ones of `IRepItem`. */
  power: (scope: string, index: number) => void;
  removePower: (scope: string, index: number) => void;
  archetype: (index: number) => void;
  removeArchetype: (index: number) => void;
  list: (index: number) => void;
  removeList: (index: number) => void;
}

/** Facts of the stored document that are not part of the class view. */
export interface IScreenMeta {
  takenBy?: { name: string };
  playerCount?: number;
  isSpellcaster?: boolean;
  sourceUrl?: string;
  importedAt?: string;
  aliases?: string[];
  unparsed?: boolean;
}

export interface IScreenSheet {
  id: string;
  name: string;
  level: number;
  archetype?: string;
}

export type TChapter =
  'classe' | 'niveis' | 'arquetipos' | 'repertorio' | 'pendencias';
