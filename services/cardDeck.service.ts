// One deck per account. Every write is validated here, against what the
// account owns; callers pass the id of the authenticated account only.
import type { Types } from 'mongoose';
import CardDeckModel from '../db/cardDecks/cardDecks';
import User from '../db/users/users';
import { connectDB } from '../lib/db';
import {
  fullCollection,
  type TCollection,
} from '../lib/cardGame/deck/collection';
import {
  droppedCopies,
  sanitizeDeck,
  validateDeck,
  type IDeckIssue,
} from '../lib/cardGame/deck/validate';
import { CARDS, DECK } from '../lib/cardGame/cards/placeholder';
import type { IDeckEntry } from '../lib/cardGame/types';

export interface IAccountDeck {
  /** The stored deck, or the house one when nothing was stored. */
  deck: IDeckEntry[];
  saved: boolean;
  collection: TCollection;
  /** Stored copies that are no longer available and were left out. */
  dropped: number;
  /** The account this deck was read for; a save must send it back. */
  owner: string;
}

const OTHER_ACCOUNT =
  'A conta mudou em outra aba. Este baralho não foi guardado.';

export type TSaveDeckResult =
  | { ok: true; deck: IDeckEntry[] }
  | { ok: false; issues: IDeckIssue[] };

export async function findAccountId(
  username: string
): Promise<Types.ObjectId | null> {
  await connectDB();
  const user = await User.findOne({ username }).select('_id').lean();
  return user?._id ?? null;
}

/** For now everyone owns everything; purchases will be read here. */
export async function getCollection(): Promise<TCollection> {
  return fullCollection(CARDS);
}

export async function getAccountDeck(
  userId: Types.ObjectId
): Promise<IAccountDeck> {
  await connectDB();
  const collection = await getCollection();
  const stored = await CardDeckModel.findOne({ userId })
    .select('cards')
    .lean<{ cards: IDeckEntry[] }>();
  const deck = stored
    ? sanitizeDeck(stored.cards, { cards: CARDS, collection })
    : DECK;
  return {
    deck,
    saved: !!stored,
    collection,
    dropped: stored ? droppedCopies(stored.cards, deck) : 0,
    owner: String(userId),
  };
}

/**
 * Stores a full deck or a draft; refuses anything else. `owner` is what the
 * client loaded: it never picks the account, it only stops a deck edited under
 * one account from landing on the one now signed in.
 */
export async function saveAccountDeck(
  userId: Types.ObjectId,
  input: unknown,
  owner: unknown
): Promise<TSaveDeckResult> {
  if (owner !== String(userId)) {
    return {
      ok: false,
      issues: [{ code: 'otherAccount', message: OTHER_ACCOUNT }],
    };
  }
  await connectDB();
  const collection = await getCollection();
  const validation = validateDeck(input, { cards: CARDS, collection });
  if (!validation.savable) return { ok: false, issues: validation.issues };

  const deck = (input as IDeckEntry[]).map(({ cardId, count }) => ({
    cardId,
    count,
  }));
  await CardDeckModel.updateOne(
    { userId },
    { $set: { cards: deck } },
    { upsert: true }
  );
  return { ok: true, deck };
}
