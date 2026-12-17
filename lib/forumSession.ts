// Messages between the forum page that hosts the portal (portal-wrapper.html)
// and the portal iframe. Only the forum knows who is logged in and owns the
// `isBatataGamer` switch (its localStorage), so it tells the portal; the
// portal asks it to save the switch and to log out. The data is cosmetic: it
// never grants anything in the app.

export const FORUM_MESSAGE_SOURCE = 'ifdb-forum';
export const PORTAL_MESSAGE_SOURCE = 'ifdb-portal';

export type ForumViewer =
  | { loggedIn: false }
  | { loggedIn: true; username: string; avatar: string | null };

export interface IForumState {
  viewer: ForumViewer;
  // "Modo visual simples" as saved on the forum.
  simple: boolean;
}

// `go`: open a page of the app in the top window, carrying the forum login
// (the forum page trades the viewer for a ticket and does the navigation).
export type PortalMessage =
  | { type: 'hello' }
  | { type: 'simple'; on: boolean }
  | { type: 'logout' }
  | { type: 'go'; path: string };

const GO_PATH_MAX = 300;

/**
 * A path the forum page may relay to the app: one leading slash, no `//`, no
 * backslash, no control characters, short, and never the SSO routes themselves.
 * The forum page applies the same rule again on its side.
 */
export function isRelayablePath(path: string): boolean {
  if (path.length > GO_PATH_MAX) return false;
  if (!path.startsWith('/') || path.startsWith('//')) return false;
  if (path.includes('\\') || /[\u0000-\u001f\u007f]/.test(path)) return false;
  return !path.startsWith('/api/auth/forum/');
}

/**
 * The relayable path of `href` when it points at a page of the app (same
 * origin as `appOrigin`); null for anything else, so it is left alone.
 */
export function appLinkPath(href: string, appOrigin: string): string | null {
  let url: URL;
  try {
    url = new URL(href, appOrigin);
  } catch {
    return null;
  }
  if (url.origin !== appOrigin) return null;
  const path = url.pathname + url.search + url.hash;
  return isRelayablePath(path) ? path : null;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** An https avatar URL, or null (the forum's blank avatar included). */
function avatarUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/** The `state` message from the forum, validated; null for anything else. */
export function parseForumState(data: unknown): IForumState | null {
  if (!isRecord(data) || data.source !== FORUM_MESSAGE_SOURCE) return null;
  if (data.type !== 'state' || !isRecord(data.viewer)) return null;
  const simple = data.simple === true;
  const viewer = data.viewer;
  if (viewer.loggedIn !== true) return { viewer: { loggedIn: false }, simple };
  const username =
    typeof viewer.username === 'string' ? viewer.username.trim() : '';
  if (!username || username.length > 64) {
    return { viewer: { loggedIn: false }, simple };
  }
  return {
    viewer: { loggedIn: true, username, avatar: avatarUrl(viewer.avatar) },
    simple,
  };
}
