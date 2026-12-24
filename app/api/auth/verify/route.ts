import { NextResponse } from 'next/server';
import {
  getAuthorizedSession,
  signToken,
  setSessionCookie,
  clearSessionCookie,
} from '@/services/auth.service';
import { canUseQuestions } from '@/lib/questionAccess';
import { canEditPortal, isPortalOwner } from '@/lib/portalAccess';
import { canManageAdventures, canSeeLinkedAccounts } from '@/lib/roles';

// A failed lookup must not break verify for everyone: treat it as "no access".
async function safeCanEditPortal(
  session: Parameters<typeof canEditPortal>[0]
): Promise<boolean> {
  try {
    return await canEditPortal(session);
  } catch (error) {
    console.error('Falha ao checar editores do portal:', error);
    return false;
  }
}

export async function GET() {
  try {
    // Reads the role fresh from the DB, so a promotion/demotion applied in the
    // database shows up on the next page load instead of being stuck in the JWT.
    const session = await getAuthorizedSession();

    if (!session) {
      await clearSessionCookie();
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    // Re-sign with the current role and reset expiry (sliding session).
    const token = signToken({
      username: session.username,
      role: session.role,
      provider: session.provider,
      via: session.via,
      provenForumUserId: session.provenForumUserId,
    });
    await setSessionCookie(token);

    return NextResponse.json({
      user: {
        username: session.username,
        role: session.role,
        provider: session.provider,
        avatarUrl: session.avatarUrl,
        forumUserId: session.forumUserId,
        canUseQuestions: canUseQuestions(session),
        canManageAdventures: canManageAdventures(session.role),
        canSeeLinkedAccounts: canSeeLinkedAccounts(session.role),
        canEditPortal: await safeCanEditPortal(session),
        isPortalOwner: isPortalOwner(session),
      },
      token,
    });
  } catch (error) {
    console.error('Verify error:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
