import type { Document, Types } from 'mongoose';

export type AdventureStatus = 'active' | 'finished';
export type AdventureXpStatus = 'pending' | 'granted' | 'failed';

export interface IAdventureParticipant {
  playerId: Types.ObjectId;
  addedAt: Date;
  addedByForumUserId: number;
  xpAwarded?: number;
  xpStatus?: AdventureXpStatus;
  xpError?: string;
  /** When the participant became 'pending' (to spot a stuck grant). */
  xpPendingSince?: Date;
}

// Name, class, level and owner of a sheet are NOT stored: they are read live.
export interface IAdventure extends Document {
  forumTopicId: number;
  topicTitle?: string;
  narratorForumUserId: number;
  narratorUsername: string;
  status: AdventureStatus;
  finishedAt?: Date;
  finishedByForumUserId?: number;
  participants: IAdventureParticipant[];
  createdAt: Date;
  updatedAt: Date;
}
