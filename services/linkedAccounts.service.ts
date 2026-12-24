import ForumAccountLink from '../db/forumAccountLinks/forumAccountLinks';
import User from '../db/users/users';
import type { ILinkedGroup } from '../lib/linkedAccounts';
import { canSeeLinkedAccounts } from '../lib/roles';
import { getAuthorizedSession } from './auth.service';
import { FORUM_BASE } from './forumAuth.service';

/**
 * Forum accounts that are linked to each other, for admins only. Returns null
 * for anyone else, before any link is read. Read only, and every query names
 * its fields: no saved password, e-mail, device or group id is ever selected
 * into the result.
 */
export async function getLinkedAccountGroups(): Promise<ILinkedGroup[] | null> {
  const session = await getAuthorizedSession();
  if (!session || !canSeeLinkedAccounts(session.role)) return null;

  const [links, withPassword] = await Promise.all([
    ForumAccountLink.find({})
      .select('-_id groupId forumUserId forumUsername lastUsedAt')
      .sort({ createdAt: 1 })
      .lean(),
    // Asked as a filter, so the ciphertext is never loaded.
    ForumAccountLink.distinct('forumUserId', {
      'secret.data': { $exists: true },
    }),
  ]);
  const users = await User.find({
    forumUserId: { $in: links.map((l) => l.forumUserId) },
  })
    .select('-_id forumUserId role avatarUrl')
    .lean();
  const known = new Map(users.map((u) => [u.forumUserId, u]));
  const saved = new Set<number>(withPassword);

  const groups = new Map<string, ILinkedGroup>();
  for (const link of links) {
    const group = groups.get(link.groupId) ?? { accounts: [] };
    const user = known.get(link.forumUserId);
    group.accounts.push({
      forumUserId: link.forumUserId,
      username: link.forumUsername,
      profileUrl: `${FORUM_BASE}/u${link.forumUserId}`,
      avatarUrl: user?.avatarUrl ?? null,
      role: user?.role ?? null,
      hasPassword: saved.has(link.forumUserId),
      lastUsedAt: link.lastUsedAt?.toISOString() ?? null,
    });
    groups.set(link.groupId, group);
  }

  // A single saved account is not linked to anything yet.
  return [...groups.values()]
    .filter((group) => group.accounts.length > 1)
    .sort((a, b) =>
      a.accounts[0].username.localeCompare(b.accounts[0].username, 'pt-BR')
    );
}
