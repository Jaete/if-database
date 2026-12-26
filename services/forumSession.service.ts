import { NextResponse } from 'next/server';
import { signToken, sessionCookieOptions, COOKIE_NAME } from './auth.service';
import {
  signProofToken,
  proofCookieOptions,
  PROOF_COOKIE,
} from './forumAuth.service';

// A relative Location keeps the browser on whatever host it already used.
// Building an absolute URL from request.nextUrl.origin would leak the origin
// the server sees internally, which behind Render's proxy is localhost:10000.
export function redirectTo(location: string) {
  return new NextResponse(null, {
    status: 307,
    headers: { Location: location },
  });
}

/**
 * The only way a forum identity gets an app session. Call it ONLY after the
 * ownership of `forumUserId` was proven (nonce, or this browser's proof cookie).
 */
export function openProvenSession(
  user: { username: string; role: string },
  forumUserId: number,
  path: string
) {
  return setProvenSession(redirectTo(path), user, forumUserId);
}

/** Same rule as `openProvenSession`, on a response the caller built. */
export function setProvenSession(
  response: NextResponse,
  user: { username: string; role: string },
  forumUserId: number
) {
  response.cookies.set(
    COOKIE_NAME,
    signToken({
      username: user.username,
      role: user.role,
      provider: 'forum',
      via: 'proof',
      provenForumUserId: forumUserId,
    }),
    sessionCookieOptions()
  );
  response.cookies.set(
    PROOF_COOKIE,
    signProofToken(forumUserId),
    proofCookieOptions()
  );
  return response;
}
