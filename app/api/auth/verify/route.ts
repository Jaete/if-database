import { after, NextResponse } from 'next/server';
import {
  getAuthorizedSession,
  signToken,
  setSessionCookie,
  clearSessionCookie,
} from '@/services/auth.service';
import { refreshForumRole } from '@/services/forumAuth.service';
import { toSessionUser } from '@/services/sessionUser.service';

export async function GET() {
  try {
    // Reads the role fresh from the DB, so a promotion/demotion applied in the
    // database shows up on the next page load instead of being stuck in the JWT.
    const session = await getAuthorizedSession();

    if (!session) {
      await clearSessionCookie();
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    // A change of forum group is read after the response, so the forum never
    // delays it: it is written to the DB (which API routes read) and reaches
    // the screen on the next load.
    const { forumUserId, role } = session;
    if (forumUserId) {
      after(() => refreshForumRole(forumUserId, role));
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

    return NextResponse.json({ user: await toSessionUser(session), token });
  } catch (error) {
    console.error('Verify error:', error);
    return NextResponse.json(
      { error: 'Erro interno do servidor' },
      { status: 500 }
    );
  }
}
