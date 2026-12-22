// Pure (browser-safe) half of the SSRF defence: URL shape and IP ranges. The
// network half (DNS + pinned connection) lives in `lib/safeFetch.ts`, which is
// server-only.

export type TSafeFetchReason =
  'bad-url' | 'blocked-host' | 'fetch-failed' | 'too-large' | 'bad-type';

/** Typed failure; the message never carries resolved/internal addresses. */
export class SafeFetchError extends Error {
  constructor(
    public reason: TSafeFetchReason,
    message?: string
  ) {
    super(message ?? reason);
    this.name = 'SafeFetchError';
  }
}

const MAX_URL_LENGTH = 2048;
const BLOCKED_SUFFIXES = [
  'local',
  'internal',
  'localhost',
  'localdomain',
  'lan',
  'home.arpa',
];

/** Parses a dotted IPv4 into 4 octets, or null if it is not one. */
export function parseIPv4(value: string): number[] | null {
  const parts = value.split('.');
  if (parts.length !== 4) return null;
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    octets.push(n);
  }
  return octets;
}

/** Parses an IPv6 (no brackets/zone; may end in a dotted IPv4) to 8 groups. */
export function parseIPv6(value: string): number[] | null {
  if (!value.includes(':') || value.includes('%')) return null;
  let text = value.toLowerCase();
  const lastColon = text.lastIndexOf(':');
  const tail = text.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    text = `${text.slice(0, lastColon + 1)}${hi}:${lo}`;
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const toGroups = (s: string) => (s === '' ? [] : s.split(':'));
  const head = toGroups(halves[0]);
  const rest = halves.length === 2 ? toGroups(halves[1]) : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 ? head.length !== 8 : missing < 1) return null;
  const all = [
    ...head,
    ...Array(halves.length === 2 ? missing : 0).fill('0'),
    ...rest,
  ];
  if (all.length !== 8) return null;
  const groups: number[] = [];
  for (const g of all) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    groups.push(parseInt(g, 16));
  }
  return groups;
}

function isPublicIPv4([a, b, c]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return false;
  if (a >= 224) return false; // multicast, reserved, broadcast
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 169 && b === 254) return false; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  return true;
}

const embeddedV4 = (hi: number, lo: number) => [
  hi >> 8,
  hi & 255,
  lo >> 8,
  lo & 255,
];

function isPublicIPv6(g: number[]): boolean {
  const zeros = (from: number, to: number) =>
    g.slice(from, to).every((x) => x === 0);
  // IPv4-mapped ::ffff:a.b.c.d
  if (zeros(0, 5) && g[5] === 0xffff) {
    return isPublicIPv4(embeddedV4(g[6], g[7]));
  }
  // NAT64 64:ff9b::/96
  if (g[0] === 0x64 && g[1] === 0xff9b && zeros(2, 6)) {
    return isPublicIPv4(embeddedV4(g[6], g[7]));
  }
  // Only global unicast 2000::/3 is ever public; the rest (::, ::1, fc00::/7,
  // fe80::/10, ff00::/8, IPv4-compatible ::a.b.c.d, ...) is refused.
  if (g[0] < 0x2000 || g[0] > 0x3fff) return false;
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x2001 && g[1] === 0) return false; // Teredo
  if (g[0] === 0x2002) return isPublicIPv4(embeddedV4(g[1], g[2])); // 6to4
  return true;
}

/** True only for a syntactically valid, publicly routable IPv4/IPv6 text. */
export function isPublicAddress(address: string): boolean {
  const v4 = parseIPv4(address);
  if (v4) return isPublicIPv4(v4);
  const v6 = parseIPv6(address.replace(/^\[|\]$/g, ''));
  return v6 ? isPublicIPv6(v6) : false;
}

/**
 * Synchronous shape check of a URL the server may fetch: https, no userinfo,
 * default port, a real public-looking hostname. IP literals must be public.
 * DNS is NOT consulted here (see `safeFetchImage`).
 */
export function assertPublicHttpsUrl(value: unknown): URL {
  if (typeof value !== 'string' || !value || value.length > MAX_URL_LENGTH) {
    throw new SafeFetchError('bad-url');
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new SafeFetchError('bad-url');
  }
  if (url.protocol !== 'https:') throw new SafeFetchError('bad-url');
  if (url.username || url.password) throw new SafeFetchError('bad-url');
  if (url.port !== '') throw new SafeFetchError('bad-url'); // 443 is dropped
  const host = url.hostname.toLowerCase();
  if (!host) throw new SafeFetchError('bad-url');
  if (host.endsWith('.')) throw new SafeFetchError('blocked-host');

  if (host.startsWith('[')) {
    if (!isPublicAddress(host)) throw new SafeFetchError('blocked-host');
    return url;
  }
  if (parseIPv4(host)) {
    if (!isPublicAddress(host)) throw new SafeFetchError('blocked-host');
    return url;
  }
  // A single label ("intranet") or a bare number never names a public site.
  if (!host.includes('.') || /^[\d.]+$/.test(host)) {
    throw new SafeFetchError('blocked-host');
  }
  if (BLOCKED_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) {
    throw new SafeFetchError('blocked-host');
  }
  return url;
}

/** Boolean form of `assertPublicHttpsUrl`, for UI and the parser. */
export function isPublicHttpsUrl(value: unknown): value is string {
  try {
    assertPublicHttpsUrl(value);
    return true;
  } catch {
    return false;
  }
}
