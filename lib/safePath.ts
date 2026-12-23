/**
 * Sanitizes the `path` a login flow returns to: a page of this app, never
 * another host (`//x`, `/\\x`) and never the SSO routes themselves (loop).
 * Returns it percent-encoded, ready for a `Location` header; `/` if refused.
 */
export function safeReturnPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return '/';
  // Browsers read "\\" as "/" and silently drop tabs and newlines.
  if (raw.includes('\\') || /[\u0000-\u001f\u007f]/.test(raw)) return '/';

  const base = 'http://app.invalid';
  const url = new URL(raw, base);
  // Dot segments may collapse into a protocol-relative "//host".
  if (url.origin !== base || url.pathname.startsWith('//')) return '/';
  if (url.pathname.startsWith('/api/auth/forum/')) return '/';
  return url.pathname + url.search + url.hash;
}

/** Forum path to land on after a switch; the login page would look failed. */
export function forumReturnPath(raw: string | null | undefined): string {
  const path = safeReturnPath(raw);
  if (path === '/' && raw !== '/') return '/forum';
  return /^\/login(?![\w-])/i.test(path) ? '/forum' : path;
}
