import type { Types } from 'mongoose';
import type { ISummonView, TUse } from '../summons/summon';

/** A species linked to one player sheet (collection `playersummons`). */
export interface IPlayerSummon {
  playerId: string;
  summonId: string;
  /** The creature's own name; absent = the species name. */
  name?: string;
  formId: string;
  image?: string;
  /** Which use of the species this link is; absent = 'summon'. */
  category?: TUse;
  /** Progression and training. */
  training?: string;
  /** Notes on how it was raised; the player reads them. */
  raising?: string;
  /** Who answers for it, when that is not the character. */
  caretaker?: string;
  /** Staff only. */
  notes?: string;
  createdBy: string;
  updatedBy?: string;
  createdAt?: Date;
  updatedAt?: Date;
}

/** The stored document: the references are ids of the database. */
export type IPlayerSummonDoc = Omit<IPlayerSummon, 'playerId' | 'summonId'> & {
  playerId: Types.ObjectId;
  summonId: Types.ObjectId;
};

/** A link as the API returns it, with its species. */
export interface IPlayerSummonView extends Omit<IPlayerSummon, 'createdBy'> {
  _id: string;
  /** Staff only. */
  createdBy?: string;
  /** Staff only: the form the player sees, when `formId` is hidden. */
  playerFormId?: string;
  summon: ISummonView;
}
