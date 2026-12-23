import { NextRequest } from 'next/server';
import {
  verifyVerifyTicket,
  readForumProfile,
  consumeVerifyNonce,
  resolveVerifiedForumUser,
  FORUM_BASE,
} from '@/services/forumAuth.service';
import { openProvenSession, redirectTo } from '@/services/forumSession.service';
import { safeReturnPath } from '@/lib/safePath';

/**
 * Without this, any site could send a visitor here with the attacker's own
 * ticket and sign them into the attacker's account. The forum page navigates
 * cross-origin, so the browser's default policy sends just its origin.
 */
function cameFromForum(request: NextRequest): boolean {
  try {
    const referer = request.headers.get('referer') ?? '';
    return new URL(referer).origin === new URL(FORUM_BASE).origin;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const path = safeReturnPath(searchParams.get('path'));
  // These pages explain a failed confirmation themselves (and the accounts ones
  // never show the app's login); `path` is already sanitized, and nothing else
  // of it is carried over.
  const page = path.split(/[?#]/)[0];
  const own = ['/avisos', '/contas', '/contas/confirmar'];
  const back = own.includes(page) ? page : '/';
  const fail = (reason: string) => redirectTo(`${back}?sso_error=${reason}`);

  try {
    if (!cameFromForum(request)) return fail('origem_invalida');

    const claim = verifyVerifyTicket(searchParams.get('ticket') ?? '');
    if (!claim) return fail('ticket_invalido');

    // Lê a página pública do usuário reivindicado e confere o nonce. Só o dono
    // consegue ter escrito o nonce nesse perfil.
    const profile = await readForumProfile(claim.userId);
    if (!profile) return fail('erro_interno');
    if (profile.fieldValue !== claim.nonce) return fail('prova_falhou');
    if (!consumeVerifyNonce(claim.nonce)) return fail('ticket_invalido');

    const result = await resolveVerifiedForumUser(
      claim.userId,
      profile.username,
      profile.avatarUrl
    );
    if (!result.success) return fail(result.error);

    return openProvenSession(result.user, claim.userId, path);
  } catch (error) {
    console.error('Forum verify-callback error:', error);
    return fail('erro_interno');
  }
}
