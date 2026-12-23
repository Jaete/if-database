import { createHash, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { safeReturnPath } from './safePath';

// Pure rules of the forum multi-account vault (no database, no cookies).

export const MAX_ACCOUNTS = 5;
export const SWITCH_TTL_MS = 60_000;
export const PENDING_TTL_MS = 15 * 60_000;
export const DEVICE_MAX_AGE_SECONDS = 90 * 24 * 60 * 60;
export const AUTHORISE_LIMIT = { max: 5, windowMs: 60 * 60_000 };
export const SUBMIT_LIMIT = { max: 3, windowMs: 10 * 60_000 };
export const BODY_LIMIT = 4096;

export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_ATTEMPTS = 5;
export const RESEND_COOLDOWN = { max: 1, windowMs: 60_000 };
export const CODE_SUBJECT_LIMIT = { max: 8, windowMs: 60 * 60_000 };
export const CODE_ADDRESS_LIMIT = { max: 8, windowMs: 60 * 60_000 };
export const NOTICE_ADDRESS_LIMIT = { max: 20, windowMs: 60 * 60_000 };
export const REVOKE_LINK_TTL_MS = 7 * 24 * 60 * 60_000;
export const REVOKE_PATH = '/contas/desconectar';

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

const EMAIL =
  /^[^\s@<>()\[\]\\,;:"]+@[^\s@<>()\[\]\\,;:"]+\.[^\s@.<>()\[\]\\,;:"]{2,}$/;

export function parseEmail(value: unknown): string | null {
  if (typeof value !== 'string' || CONTROL_CHARS.test(value)) return null;
  const email = value.trim();
  if (email.length > 254 || !EMAIL.test(email)) return null;
  const at = email.lastIndexOf('@');
  return `${email.slice(0, at)}${email.slice(at).toLowerCase()}`;
}

/** Key of a mailbox for the limits: case and "+tag" do not make a new one. */
export function addressKey(email: string): string {
  const [local, domain] = email.toLowerCase().split('@');
  return `${local.split('+')[0]}@${domain}`;
}

export function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  const dot = domain.lastIndexOf('.');
  const hide = (part: string) => `${part.slice(0, part.length > 2 ? 2 : 1)}***`;
  return `${hide(local)}@${hide(domain.slice(0, dot))}${domain.slice(dot)}`;
}

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

export const parseCode = (value: unknown): string | null =>
  typeof value === 'string' && /^\d{6}$/.test(value.trim())
    ? value.trim()
    : null;

/** Coarse on purpose: enough to recognise a device, no versions. */
export function deviceLabel(userAgent: string | null): string {
  const ua = userAgent ?? '';
  const find = (table: [RegExp, string][]) =>
    table.find(([pattern]) => pattern.test(ua))?.[1];
  const browser = find([
    [/Edg(e|A|iOS)?\//, 'Edge'],
    [/OPR\/|Opera/, 'Opera'],
    [/SamsungBrowser/, 'Samsung Internet'],
    [/Firefox|FxiOS/, 'Firefox'],
    [/Chrome|CriOS/, 'Chrome'],
    [/Safari/, 'Safari'],
  ]);
  const system = find([
    [/Android/, 'Android'],
    [/iPhone|iPad|iPod/, 'iOS'],
    [/Windows/, 'Windows'],
    [/CrOS/, 'ChromeOS'],
    [/Mac OS X|Macintosh/, 'macOS'],
    [/Linux/, 'Linux'],
  ]);
  return `${browser ?? 'Navegador desconhecido'} em ${system ?? 'sistema desconhecido'}`;
}
