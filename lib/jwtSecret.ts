/**
 * Secret that signs sessions and forum tickets. The public fallback exists only
 * for development: in production a missing JWT_SECRET fails the request that
 * needs it (never at import time, so `next build` works without it).
 */
export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET não definido');
  }
  return 'fallback-dev-secret';
}
