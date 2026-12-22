import { NextRequest } from 'next/server';
import {
  verifyForumTicket,
  verifyProofToken,
  resolveProvenForumUser,
  PROOF_COOKIE,
} from '@/services/forumAuth.service';
import { openProvenSession, redirectTo } from '@/services/forumSession.service';
import { safeReturnPath } from '@/lib/safePath';

/** The forum page that runs the nonce handshake and comes back to `path`. */
function proveAt(path: string): string | null {
  const ssoUrl = process.env.NEXT_PUBLIC_FORUM_SSO_URL;
  if (!ssoUrl) return null;
  const separator = /[?#]/.test(ssoUrl) ? '&' : '?';
  return `${ssoUrl}${separator}path=${encodeURIComponent(path)}`;
}

/**
 * The SSO ticket only says who the forum page CLAIMS is logged in (anyone can
 * ask for one), so it opens a session only for a forum account this browser has
 * already proven. Otherwise the browser is sent to prove it first.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const path = safeReturnPath(searchParams.get('path'));

  const fail = (reason: string) => redirectTo(`/?sso_error=${reason}`);

  try {
    const identity = verifyForumTicket(searchParams.get('ticket') ?? '');
    if (!identity) return fail('ticket_invalido');

    const proven = verifyProofToken(
      request.cookies.get(PROOF_COOKIE)?.value ?? ''
    );
    if (proven === identity.forumUserId) {
      const user = await resolveProvenForumUser(proven);
      if (user) return openProvenSession(user, proven, path);
    }

    const handshake = proveAt(path);
    return handshake ? redirectTo(handshake) : fail('erro_interno');
  } catch (error) {
    console.error('Forum callback error:', error);
    return fail('erro_interno');
  }
}
