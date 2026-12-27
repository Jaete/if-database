import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'crypto';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { connectDB } from '@/lib/db';
import User from '@/db/users/users';
import Time from '@/lib/time';
import { jwtSecret } from '@/lib/jwtSecret';

export const COOKIE_NAME = 'session';
const TOKEN_EXPIRY = Time.days(3);

// ===== PASSWORD HASHING =====

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  const hashBuf = scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');

  if (hashBuf.length !== keyBuf.length) return false;
  return timingSafeEqual(hashBuf, keyBuf);
}

// ===== TOKEN MANAGEMENT =====

export interface TokenPayload {
  username: string;
  role: string;
  provider: string;
  /**
   * How the session was opened. Absent on tokens issued before this field,
   * which stay valid only for `provider: 'local'` (see getAuthorizedSession).
   */
  via?: 'password' | 'proof';
  /** Forum account whose ownership was proven; only set with `via: 'proof'`. */
  provenForumUserId?: number;
  iat: number;
  exp: number;
}

function base64url(str: string): string {
  return Buffer.from(str).toString('base64url');
}

function fromBase64url(str: string): string {
  return Buffer.from(str, 'base64url').toString('utf-8');
}

export function signToken(payload: Omit<TokenPayload, 'iat' | 'exp'>): string {
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + TOKEN_EXPIRY;

  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify({ ...payload, iat, exp }));
  const signature = createHmac('sha256', jwtSecret())
    .update(`${header}.${body}`)
    .digest('base64url');

  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string): TokenPayload | null {
  // Outside the try: a missing secret is a server error, not a bad token.
  const secret = jwtSecret();
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;

    const [header, body, signature] = parts;
    const expectedSig = createHmac('sha256', secret)
      .update(`${header}.${body}`)
      .digest('base64url');

    const sigBuf = Buffer.from(signature, 'base64url');
    const expectedBuf = Buffer.from(expectedSig, 'base64url');

    if (sigBuf.length !== expectedBuf.length) return null;
    if (!timingSafeEqual(sigBuf, expectedBuf)) return null;

    const payload: TokenPayload = JSON.parse(fromBase64url(body));

    if (payload.exp < Math.floor(Date.now() / 1000)) return null;

    return payload;
  } catch {
    return null;
  }
}

// ===== COOKIE HELPERS =====

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: TOKEN_EXPIRY,
    path: '/',
  };
}

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, sessionCookieOptions());
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}

export async function getSessionFromCookie(): Promise<TokenPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyToken(token);
}

// Authentication comes from the signed JWT (proves who you are, no DB hit);
// authorization (role) is always read fresh from the DB, so promoting or
// demoting a user in the database takes effect on their next request instead
// of being frozen in the token until it expires.
//
// `cache` makes the layout and the page of one render share a single lookup;
// route handlers are not deduplicated. Treat the result as read-only.
export const getAuthorizedSession = cache(async function (): Promise<{
  username: string;
  role: string;
  provider: string;
  avatarUrl?: string;
  forumUserId?: number;
  via?: 'password' | 'proof';
  provenForumUserId?: number;
} | null> {
  const session = await getSessionFromCookie();
  if (!session) return null;
  // Old forum tokens could be opened with a forged ticket: all are refused.
  if (!session.via && session.provider !== 'local') return null;

  await connectDB();
  const user = await User.findOne({ username: session.username })
    .select('role provider avatarUrl forumUserId password')
    .lean<{
      role: string;
      provider?: string;
      avatarUrl?: string;
      forumUserId?: number;
      password?: string;
    } | null>();
  if (!user) return null;
  // No password left means the forum owner took the name over: whoever had
  // registered it keeps no session, only proof of the forum account counts.
  if (session.via !== 'proof' && !user.password) return null;
  // The name may have moved to another account since the token was signed.
  if (
    session.via === 'proof' &&
    session.provenForumUserId !== user.forumUserId
  ) {
    return null;
  }

  // The avatar rides along with the role rather than the token: it changes on
  // the forum whenever the user wants, and a JWT would keep serving the old one
  // until it expired.
  return {
    username: session.username,
    role: user.role,
    provider: user.provider ?? 'local',
    avatarUrl: user.avatarUrl,
    forumUserId: user.forumUserId,
    via: session.via,
    provenForumUserId: session.provenForumUserId,
  };
});

/**
 * Forum account id that the caller PROVED to own, read from the signed session
 * cookie only (no database, no lookup by name); null without such proof.
 * Meant for routes that act on a forum id (`/api/alerts/*`). Throws when
 * JWT_SECRET is unset, instead of trusting the development fallback secret.
 */
export async function getProvenForumUser(): Promise<number | null> {
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET não definido');
  }
  const session = await getSessionFromCookie();
  if (session?.via !== 'proof') return null;
  const id = session.provenForumUserId;
  return typeof id === 'number' && Number.isInteger(id) && id > 0 ? id : null;
}

// ===== AUTH SERVICE =====

export async function authenticateUser(
  username: string,
  password: string
): Promise<{
  success: boolean;
  token?: string;
  user?: { username: string; role: string; provider: string };
  error?: string;
}> {
  try {
    await connectDB();
    const user = await User.findOne({ username }).lean();

    if (!user) {
      return { success: false, error: 'Credenciais inválidas' };
    }

    if (!user.password) {
      return {
        success: false,
        error: 'Esta conta entra pelo fórum',
      };
    }

    const isValid = verifyPassword(password, user.password);
    if (!isValid) {
      return { success: false, error: 'Credenciais inválidas' };
    }

    const provider = user.provider ?? 'local';
    const token = signToken({
      username: user.username,
      role: user.role,
      provider,
      via: 'password',
    });
    return {
      success: true,
      token,
      user: { username: user.username, role: user.role, provider },
    };
  } catch (error) {
    console.error('Auth error:', error);
    return { success: false, error: 'Erro interno do servidor' };
  }
}
