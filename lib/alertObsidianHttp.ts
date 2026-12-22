/** HTTP helpers of the `/api/alerts/obsidian/*` routes. */
import { clientIp } from './clientIp';
import { createFixedWindowLimiter } from './fixedWindowLimiter';

/** Desktop, iOS and Android origins of the Obsidian app. */
const PLUGIN_ORIGINS = [
  'app://obsidian.md',
  'capacitor://localhost',
  'http://localhost',
];

export function pluginCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('origin');
  if (!origin || !PLUGIN_ORIGINS.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    Vary: 'Origin',
  };
}

export const pluginPreflight = (request: Request) =>
  new Response(null, {
    status: 204,
    headers: {
      ...pluginCorsHeaders(request),
      'Access-Control-Max-Age': '86400',
    },
  });

export const pluginJson = (
  request: Request,
  body: unknown,
  status = 200,
  headers: Record<string, string> = {}
) =>
  Response.json(body, {
    status,
    headers: {
      ...pluginCorsHeaders(request),
      'Cache-Control': 'no-store',
      ...headers,
    },
  });

/** The token travels only in the header, never in the URL. */
export const bearerToken = (request: Request): string | null =>
  /^Bearer ([A-Za-z0-9_-]{43})$/.exec(
    request.headers.get('authorization') ?? ''
  )?.[1] ?? null;

/**
 * Per address and in total. Render documents no header as trustworthy, so only
 * the total is sure to hold against someone who forges the address.
 */
export function createPluginLimiter(
  perClient: number,
  total: number,
  windowMs = 60_000
) {
  const clients = createFixedWindowLimiter(perClient, windowMs);
  const all = createFixedWindowLimiter(total, windowMs);
  return {
    hit: (request: Request) => clients.hit(clientIp(request)) && all.hit('all'),
  };
}

/** True only when a browser says the request comes from this very host. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
