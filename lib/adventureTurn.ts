// Whose turn it is in an adventure, from one person's point of view. Pure.
import { expectedPlayers } from './adventurePostRound';

export type TAdventureState =
  | 'unread'
  | 'noPlayers'
  // The viewer is the narrator.
  | 'yourNarration'
  | 'waitingPlayers'
  // The viewer is not the narrator.
  | 'narratorTurn'
  | 'onlyYou'
  | 'youAndOthers'
  | 'youPosted'
  | 'playersPosting';

export interface IAdventureTurn {
  state: TAdventureState;
  posted: number;
  total: number;
  missing: number;
}

export function adventureTurn(input: {
  userId: number;
  narratorUserId: number;
  /** Sheets of the participants plus the watchers. */
  people: { ownerForumUserId?: number | null; status?: string | null }[];
  watch?: {
    problem?: string | null;
    roundPostId?: number | null;
    postedUserIds?: number[];
  } | null;
}): IAdventureTurn {
  const { userId, narratorUserId, people, watch } = input;
  const expected = expectedPlayers({ participants: people, narratorUserId });
  const total = expected.length;

  if (!watch || watch.problem || watch.roundPostId == null) {
    return { state: 'unread', posted: 0, total, missing: total };
  }

  const postedIds = new Set(watch.postedUserIds ?? []);
  const posted = expected.filter((id) => postedIds.has(id)).length;
  const missing = total - posted;
  const turn = (state: TAdventureState) => ({ state, posted, total, missing });

  if (!total) return turn('noPlayers');
  if (userId === narratorUserId) {
    return turn(missing ? 'waitingPlayers' : 'yourNarration');
  }
  if (!missing) return turn('narratorTurn');
  if (!expected.includes(userId)) return turn('playersPosting');
  if (postedIds.has(userId)) return turn('youPosted');
  return turn(missing === 1 ? 'onlyYou' : 'youAndOthers');
}

/** States in which the adventure is waiting for the viewer. */
export const isViewerTurn = (state: TAdventureState) =>
  state === 'onlyYou' || state === 'youAndOthers' || state === 'yourNarration';
