import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { safeReturnPath } from './safePath';

// Pure rules of the forum multi-account vault (no database, no cookies).

export const MAX_ACCOUNTS = 5;
export const SWITCH_TTL_MS = 60_000;
export const PENDING_TTL_MS = 15 * 60_000;
export const DEVICE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
export const AUTHORISE_LIMIT = { max: 5, windowMs: 60 * 60_000 };
export const SUBMIT_LIMIT = { max: 3, windowMs: 10 * 60_000 };
export const BODY_LIMIT = 4096;

export const APP_DEVICE_COOKIE = 'vault_device';
export const EMBED_DEVICE_COOKIE = 'vault_device_embed';

export const CONFIRM_PATH = '/contas/confirmar';

const PASSWORD_MAX = 128;
const USERNAME_MAX = 64;
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

/** A 256 bit random value, used for device cookies and switch tokens. */
export const newToken = () => randomBytes(32).toString('base64url');

export const isToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);

export const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');

export function samePassword(a: string, b: string): boolean {
  const digest = (v: string) => createHash('sha256').update(v).digest();
  return timingSafeEqual(digest(a), digest(b));
}

/** The password as typed (never trimmed), or null when unusable. */
export function parsePassword(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (!value || value.length > PASSWORD_MAX) return null;
  return CONTROL_CHARS.test(value) ? null : value;
}

export function parseUsername(value: unknown): string | null {
  if (typeof value !== 'string' || CONTROL_CHARS.test(value)) return null;
  const name = value.trim();
  return name && name.length <= USERNAME_MAX ? name : null;
}

export function parseForumUserId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return null;
  return Number(value);
}

export const normalizeForumName = (name: string) =>
  name.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();

export const sameForumName = (a: string, b: string) =>
  normalizeForumName(a) === normalizeForumName(b);

/** Forum path to land on after a switch; the login page would look failed. */
export function forumReturnPath(raw: string | null | undefined): string {
  const path = safeReturnPath(raw);
  if (path === '/' && raw !== '/') return '/forum';
  return /^\/login(?![\w-])/i.test(path) ? '/forum' : path;
}

/**
 * True only for a real top-level navigation: the page that carries a password
 * must never be fetched, framed or prefetched.
 */
export function isTopLevelNavigation(headers: Headers): boolean {
  if (headers.get('sec-fetch-mode') !== 'navigate') return false;
  if (headers.get('sec-fetch-dest') !== 'document') return false;
  const purpose = `${headers.get('sec-purpose') ?? ''} ${
    headers.get('purpose') ?? ''
  }`;
  return !/prefetch|prerender/i.test(purpose);
}
