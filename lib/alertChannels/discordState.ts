/**
 * OAuth `state`: the query carries a random value, an httpOnly cookie carries
 * the same value signed together with the proven forum account that started it.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const STATE_COOKIE = 'ifdb_discord_state';
export const STATE_TTL_SECONDS = 600;
export const STATE_COOKIE_PATH = '/api/alerts/discord';

const sign = (value: string): Buffer => {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET não definido');
  return createHmac('sha256', secret).update(`discord-state:${value}`).digest();
};

export function createOAuthState(
  forumUserId: number,
  now = Date.now()
): { state: string; cookie: string } {
  const state = randomBytes(24).toString('base64url');
  const body = `${state}.${forumUserId}.${now + STATE_TTL_SECONDS * 1000}`;
  return { state, cookie: `${body}.${sign(body).toString('base64url')}` };
}

export function verifyOAuthState(
  cookie: string | undefined,
  state: string | null,
  forumUserId: number,
  now = Date.now()
): boolean {
  const parts = cookie?.split('.') ?? [];
  if (parts.length !== 4 || !state) return false;
  const [nonce, owner, expires, signature] = parts;
  const expected = sign(`${nonce}.${owner}.${expires}`);
  const given = Buffer.from(signature, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return false;
  }
  return (
    nonce === state && Number(owner) === forumUserId && Number(expires) > now
  );
}
