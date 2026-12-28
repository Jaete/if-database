// Medals: limits, shapes and checks shared by server and client. Pure.

export const MEDAL_TITLE_MAX = 60;
export const MEDAL_DESCRIPTION_MAX = 200;
/** Accounts per grant request. */
export const MEDAL_GRANT_MAX = 50;

/**
 * Served by the app itself: medals imported without an image keep a valid
 * `icon`. The manual form keeps it on edit but never creates with it.
 */
export const DEFAULT_MEDAL_ICON = '/medals/default.svg';

/** One medal as the forum receives it (public route and postMessage). */
export interface IPublicMedal {
  id: string;
  title: string;
  description: string;
  icon: string;
}

/** A medal in the CMS list. */
export interface IMedalView extends IPublicMedal {
  holders: number;
}

/** A forum account as the staff screens name it. */
export interface IMedalAccount {
  forumUserId: number;
  /** Character name, or the forum name for an account without a sheet. */
  name: string;
  /** Forum name, when the account has an app user. */
  account?: string;
  image?: string;
}

/** What the picker (embed) needs to draw itself. */
export interface IMedalPickerData {
  account: { forumUserId: number; name: string };
  medals: IPublicMedal[];
  owned: string[];
}

export interface IMedalGrantResult {
  /** False when the account already had the medal. */
  created: boolean;
  grantId: string;
  medal: { id: string; title: string };
  medals: IPublicMedal[];
}

export interface IMedalImportResult {
  created: number;
  updated: number;
  ignored: number;
  invalid: number;
}

/** Titles are the same without accents, case or extra spaces. */
export const medalTitleKey = (title: string) =>
  title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/** Error of the title, or null. */
export const medalTitleError = (title: string): string | null => {
  if (!title.trim()) return 'Dê um título.';
  return title.trim().length > MEDAL_TITLE_MAX
    ? `O título tem até ${MEDAL_TITLE_MAX} caracteres.`
    : null;
};

export const medalDescriptionError = (description: string): string | null => {
  if (!description.trim()) return 'Escreva uma descrição.';
  return description.trim().length > MEDAL_DESCRIPTION_MAX
    ? `A descrição tem até ${MEDAL_DESCRIPTION_MAX} caracteres.`
    : null;
};

export const isForumUserId = (id: unknown): id is number =>
  typeof id === 'number' && Number.isSafeInteger(id) && id > 0;

export const accountCount = (n: number) =>
  n === 0 ? 'Ninguém ainda' : n === 1 ? '1 conta' : `${n} contas`;
