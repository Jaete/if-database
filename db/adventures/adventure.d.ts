import type { IPostStamp } from '../../lib/adventurePostRound';
import type { Document, Types } from 'mongoose';

export type AdventureStatus = 'active' | 'finished';
export type AdventureXpStatus = 'pending' | 'granted' | 'failed';

export type AdventureLootStatus = 'pending' | 'granted' | 'failed';
export type AdventureLedgerStatus = 'open' | 'settled';

export interface IAdventureItemLine {
  itemId: Types.ObjectId;
  name: string;
  qty: number;
}

export interface IAdventureLedgerRecipient {
  playerId: Types.ObjectId;
  /** XP of this recipient (kind 'xp' only). */
  xp?: number;
  /** Gil of this recipient (kind 'item' only). */
  gil?: number;
  items?: IAdventureItemLine[];
}

/** A record made during the adventure; the sheets only change at the finish. */
export interface IAdventureLedgerEntry {
  _id: Types.ObjectId;
  kind: 'xp' | 'item';
  recipients: IAdventureLedgerRecipient[];
  reason?: string;
  forumPostId?: number;
  status: AdventureLedgerStatus;
  /** Round of the finish that settled it. */
  settledRound?: number;
  /** Bumped on every edit; the finish checks the seal against it. */
  rev: number;
  createdAt: Date;
  createdByForumUserId: number;
  createdByUsername: string;
  updatedAt?: Date;
  updatedByForumUserId?: number;
}

export interface IAdventureParticipant {
  playerId: Types.ObjectId;
  addedAt: Date;
  addedByForumUserId: number;
  /** When the owner was already here without a sheet (alerts entry date). */
  watchingSince?: Date;
  xpAwarded?: number;
  xpStatus?: AdventureXpStatus;
  xpError?: string;
  /** When the participant became 'pending' (to spot a stuck grant). */
  xpPendingSince?: Date;
  /** Lines written to the sheet diary, kept so a retry repeats them. */
  xpLines?: { line: string; value: number }[];
  gilAwarded?: number;
  itemsAwarded?: IAdventureItemLine[];
  lootStatus?: AdventureLootStatus;
  lootError?: string;
  lootPendingSince?: Date;
}

/**
 * A forum account in the adventure without a sheet: it only gets the post
 * alerts. Kept apart from `participants` so no reward flow can see it.
 */
export interface IAdventureWatcher {
  forumUserId: number;
  /** Forum name, read from the account by the server. */
  username: string;
  addedAt: Date;
  addedByForumUserId: number;
}

export type AdventureSourceKind = 'source' | 'bonus' | 'entry';
export type AdventureSourceScope = 'group' | 'individual';

/** Where an XP line of a round came from. */
export interface IRoundXpLine {
  line: string;
  value: number;
  scope: AdventureSourceScope;
  kind: AdventureSourceKind;
  entryId?: Types.ObjectId;
  forumPostId?: number;
}

/** Where gil of a round came from: the mission (group or adjusted) or an entry. */
export interface IRoundGilLine {
  value: number;
  source: 'mission' | 'entry';
  scope: AdventureSourceScope;
  entryId?: Types.ObjectId;
  forumPostId?: number;
  reason?: string;
}

export interface IRoundItemLine extends IAdventureItemLine {
  entryId?: Types.ObjectId;
  forumPostId?: number;
  /** Catalog icon at the time of the finish. */
  icon?: string;
}

/** A source of the whole round (the group receipt, a ledger entry). */
export interface IRoundSource {
  line: string;
  unit: 'xp' | 'gil' | 'item';
  value: number;
  scope: AdventureSourceScope;
  kind: AdventureSourceKind;
  /** 'all' or the sheets it went to. */
  recipients: 'all' | Types.ObjectId[];
  entryId?: Types.ObjectId;
  forumPostId?: number;
  /** Ledger entry kind ('xp' | 'item'), only when `kind` is 'entry'. */
  entryKind?: 'xp' | 'item';
}

/** Photograph of one character at the finish; the payout statuses follow it. */
export interface IRoundParticipant {
  playerId: Types.ObjectId;
  name: string;
  className?: string;
  /** Sealed level at the finish. */
  level: number;
  /** Level reachable after the grant, only when it is above `level`. */
  levelUnlocked?: number;
  ownerUsername?: string;
  image?: string;
  xp: number;
  xpLines: IRoundXpLine[];
  gil: number;
  gilLines: IRoundGilLine[];
  items: IRoundItemLine[];
  xpStatus: AdventureXpStatus;
  xpError?: string;
  lootStatus?: AdventureLootStatus;
  lootError?: string;
}

/** One finish. Append-only: never rewritten, never removed (not by a reopen). */
export interface IAdventureRound {
  round: number;
  finishedAt: Date;
  finishedByForumUserId: number;
  finishPostId?: number;
  receiptLabel?: string;
  sources: IRoundSource[];
  participants: IRoundParticipant[];
}

/**
 * Cache of the topic's last read (who posted since the narrator's last post).
 * Written only by the post watch, without touching `updatedAt`; never exposed.
 */
export interface IAdventurePostWatch {
  lastPostId: number;
  postCount: number;
  pageSize: number;
  slug?: string;
  roundPostId: number | null;
  postedUserIds: number[];
  /** Latest post of each player in the round, newest first (max 20). */
  posters?: { userId: number; name: string; postId: number }[];
  /** Author of the newest post. */
  lastAuthor?: string;
  /** Dates of the newest posts seen: tells a repost under a reused id. */
  stamps?: IPostStamp[];
  readAt: Date;
  problem?: 'login' | 'gone';
}

// Name, class, level and owner of a sheet are read live, except in `rounds`,
// which keeps the photograph of each finish.
export interface IAdventure extends Document {
  forumTopicId: number;
  topicTitle?: string;
  narratorForumUserId: number;
  narratorUsername: string;
  status: AdventureStatus;
  finishedAt?: Date;
  finishedByForumUserId?: number;
  participants: IAdventureParticipant[];
  watchers?: IAdventureWatcher[];
  ledger?: IAdventureLedgerEntry[];
  /** Finish round; bumped by a reopen. */
  round?: number;
  /** Every finish, oldest first. Append-only (audit). */
  rounds?: IAdventureRound[];
  postWatch?: IAdventurePostWatch;
  /** Set at registration until the "adventure started" message is handled. */
  startNotice?: boolean;
  createdAt: Date;
  updatedAt: Date;
}
