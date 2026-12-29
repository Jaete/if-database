// Messages between the forum page that hosts the portal (portal-wrapper.html)
// and the portal iframe. Only the forum knows who is logged in and owns the
// `isBatataGamer` switch (its localStorage), so it tells the portal; the
// portal asks it to save the switch, to log out and to open the forum's admin
// panel. The data is cosmetic: it never grants anything in the app (the forum
// user id only selects the alerts of the portal's bell, a public endpoint; the
// admin flag only shows a button, and the forum checks the access itself).

import { parseAlertIds, type AlertOp, type IAlertMarks } from './portalAlerts';

export const FORUM_MESSAGE_SOURCE = 'ifdb-forum';
export const PORTAL_MESSAGE_SOURCE = 'ifdb-portal';

export type ForumViewer =
  | { loggedIn: false }
  | {
      loggedIn: true;
      username: string;
      avatar: string | null;
      // Forum administrator, only from a wrapper that says so.
      admin?: true;
      // Forum moderator or narrator, same rule.
      staff?: true;
    };

export interface IForumAlerts extends IAlertMarks {
  // Public on the forum.
  userId: number;
}

export type PortalTheme = 'light' | 'dark';

// The forum names the themes as the `?tema=` parameter does.
export type ForumTheme = 'claro' | 'escuro';

export interface IForumState {
  viewer: ForumViewer;
  // "Modo visual simples" as saved on the forum.
  simple: boolean;
  // The theme picked on the forum; absent while it follows the system.
  theme?: PortalTheme;
  // Only for a logged-in visitor, and only from a wrapper that sends the id.
  alerts?: IForumAlerts;
}

// `go`: open a page of the app in the top window, carrying the forum login
// (the forum page trades the viewer for a ticket and does the navigation).
export type PortalMessage =
  | { type: 'hello' }
  | { type: 'simple'; on: boolean }
  | { type: 'theme'; theme: ForumTheme }
  | { type: 'logout' }
  // Open the forum's admin panel; the link (session data) stays on the forum.
  | { type: 'admin' }
  | { type: 'go'; path: string }
  | { type: 'alerts'; op: AlertOp; ids: string[] };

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
  const base = {
    simple: data.simple === true,
    ...(data.theme === 'claro' && { theme: 'light' as const }),
    ...(data.theme === 'escuro' && { theme: 'dark' as const }),
  };
  const viewer = data.viewer;
  if (viewer.loggedIn !== true) {
    return { viewer: { loggedIn: false }, ...base };
  }
  const username =
    typeof viewer.username === 'string' ? viewer.username.trim() : '';
  if (!username || username.length > 64) {
    return { viewer: { loggedIn: false }, ...base };
  }
  const alerts = forumAlerts(viewer.forumUserId, data.alerts);
  return {
    viewer: {
      loggedIn: true,
      username,
      avatar: avatarUrl(viewer.avatar),
      ...(viewer.admin === true && { admin: true as const }),
      ...(viewer.staff === true && { staff: true as const }),
    },
    ...base,
    ...(alerts && { alerts }),
  };
}

/** The bell's data, or null without a valid forum user id (positive, 9 digits). */
function forumAlerts(userId: unknown, marks: unknown): IForumAlerts | null {
  if (typeof userId !== 'number' || !Number.isInteger(userId)) return null;
  if (userId < 1 || userId > 999_999_999) return null;
  const record = isRecord(marks) ? marks : {};
  return {
    userId,
    dismissed: parseAlertIds(record.dismissed),
    seen: parseAlertIds(record.seen),
    read: parseAlertIds(record.read),
  };
}
