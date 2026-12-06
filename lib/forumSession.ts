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

export type PortalMessage =
  { type: 'hello' } | { type: 'simple'; on: boolean } | { type: 'logout' };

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
