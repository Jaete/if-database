// postMessage contract between the medal picker (iframe) and the forum page.
import type { IPublicMedal } from './medal';

export const MEDAL_MSG_TYPE = 'ifdb:medals';

export type TMedalMessage =
  | { event: 'ready' }
  | {
      event: 'changed';
      forumUserId: number;
      medals: IPublicMedal[];
      granted?: { id: string; title: string };
    }
  | { event: 'undo-failed'; medalId: string }
  | { event: 'close' };

/** To the forum only: never '*'. No-op outside an iframe. */
export function postMedalMessage(
  forumOrigin: string,
  message: TMedalMessage
): void {
  if (!forumOrigin || typeof window === 'undefined') return;
  if (window.parent === window) return;
  window.parent.postMessage({ type: MEDAL_MSG_TYPE, ...message }, forumOrigin);
}

/** The medal id of a valid "undo" from the forum page, or null. Pure. */
export function parseUndoMessage(
  event: { origin: string; source: unknown; data: unknown },
  forumOrigin: string,
  parent: unknown
): string | null {
  if (!forumOrigin || event.origin !== forumOrigin) return null;
  if (!parent || event.source !== parent) return null;
  const data = event.data as {
    type?: unknown;
    action?: unknown;
    medalId?: unknown;
  } | null;
  if (!data || typeof data !== 'object') return null;
  if (data.type !== MEDAL_MSG_TYPE || data.action !== 'undo') return null;
  return typeof data.medalId === 'string' && data.medalId ? data.medalId : null;
}
