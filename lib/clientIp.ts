/**
 * Caller address behind the proxy, for rate limiting only: a client can spoof
 * these headers when no proxy overwrites them.
 */
export function clientIp(request: Request): string {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'unknown'
  );
}
