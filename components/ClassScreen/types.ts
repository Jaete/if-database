/**
 * What the screen can ask an editor to do. Index -1 adds. A button is only
 * shown when its handler exists.
 */
export interface IScreenEdit {
  overview: () => void;
  /** `scope` and `index` are the ones of `IRepItem`. */
  power: (scope: string, index: number) => void;
  archetype: (index: number) => void;
  /** `null` adds the next level. */
  level?: (level: number | null) => void;
  removeLevel?: (level: number) => void;
  addPower?: (scope: string) => void;
  removePower?: (scope: string, index: number) => void;
  addArchetype?: () => void;
  removeArchetype?: (index: number) => void;
  list?: (index: number) => void;
  removeList?: (index: number) => void;
  /** Back to the text of the published document (2.0 classes). */
  revert?: (target: string, field: string) => void;
  /** A form with only these fields of a kit edit target (2.0 classes). */
  fields?: (target: string, fields: string[], name: string) => void;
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

/** `busca` is not in the rail: it is the search and keyword results. */
export type TChapter =
  | 'classe'
  | 'regras'
  | 'niveis'
  | 'arquetipos'
  | 'habilidades'
  | 'tecnicas'
  | 'magias'
  | 'busca'
  | 'pendencias';

export interface IScreenPage {
  id: TChapter;
  label: string;
  /** Shorter label of the phone bar. */
  short: string;
  /** What the page answers, under its name in the rail. */
  question: string;
  count: number;
}
