import type { ISessionUser } from '@/lib/sessionUser';
import { canEditPortal, isPortalOwner } from '../lib/portalAccess';
import {
  canManageAdventures,
  canManageMedals,
  canSeeLinkedAccounts,
} from '../lib/roles';
import type { getAuthorizedSession } from './auth.service';

type Session = NonNullable<Awaited<ReturnType<typeof getAuthorizedSession>>>;

// A failed lookup must not break the session for everyone: treat it as
// "no access".
async function safeCanEditPortal(session: Session): Promise<boolean> {
  try {
    return await canEditPortal(session);
  } catch (error) {
    console.error('Falha ao checar editores do portal:', error);
    return false;
  }
}

/** Shared by the root layout and /api/auth/verify, so both send the same. */
export async function toSessionUser(session: Session): Promise<ISessionUser> {
  return {
    username: session.username,
    role: session.role,
    provider: session.provider,
    avatarUrl: session.avatarUrl,
    forumUserId: session.forumUserId,
    canManageAdventures: canManageAdventures(session.role),
    canSeeLinkedAccounts: canSeeLinkedAccounts(session.role),
    canEditPortal: await safeCanEditPortal(session),
    canManageMedals: canManageMedals(session.role),
    isPortalOwner: isPortalOwner(session),
  };
}
