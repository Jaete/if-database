// The account of a request coming from the embedded tavern.
import type { Types } from 'mongoose';
import User from '../db/users/users';
import { connectDB } from '../lib/db';
import { TAVERN_ACCOUNT_HEADER } from '../lib/tavernAccount';
import { getEmbedSession } from './embedAuth.service';

export const isTavernEmbedRequest = (request: Request) =>
  request.headers.has(TAVERN_ACCOUNT_HEADER);

/**
 * The embed session, only when it is of the account the request names: a cookie
 * left by another forum account is never used.
 */
export async function getTavernEmbedAccount(request: Request) {
  const expected = Number(request.headers.get(TAVERN_ACCOUNT_HEADER));
  if (!Number.isInteger(expected) || expected <= 0) return null;
  const session = await getEmbedSession();
  if (!session || session.forumUserId !== expected) return null;
  await connectDB();
  const user = await User.findOne({ forumUserId: expected })
    .select('_id username avatarUrl')
    .lean<{
      _id: Types.ObjectId;
      username: string;
      avatarUrl?: string;
    } | null>();
  if (!user) return null;
  return {
    userId: user._id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    forumUserId: expected,
  };
}
