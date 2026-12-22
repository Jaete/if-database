// Messages from an embed to the modal that hosts it (the forum's class-modal.js
// or the portal's own modal, which runs on the app's origin).

/**
 * Posts a message to the parent window. It goes to both possible origins and
 * the browser only delivers it to the one that really is the parent. No-op
 * outside an iframe.
 */
export function postToHost(
  forumOrigin: string | undefined,
  message: Record<string, unknown>
) {
  if (typeof window === 'undefined' || window.parent === window) return;
  const origins = [forumOrigin, window.location.origin].filter(
    (origin): origin is string => !!origin
  );
  for (const origin of origins) {
    window.parent.postMessage({ source: 'ifdb-embed', ...message }, origin);
  }
}

/**
 * Asks the forum to open one of the adventure screens (`/embed/aventura/...`)
 * in its modal: they never open inside the post's iframe, where the session
 * cookie does not exist for a screen of their own. With no parent frame (the
 * embed opened directly) it navigates the current window instead.
 */
export function openAdventureScreen(
  forumOrigin: string | undefined,
  path: string
) {
  if (window.parent === window) {
    window.location.assign(path);
    return;
  }
  postToHost(forumOrigin, { type: 'embed:open-aventura', path });
}

/**
 * Tells the forum page that the public state of this topic's adventure changed
 * (started, group, ledger, finish), so the cards drawn in other posts read the
 * status again without a reload.
 */
export function notifyAdventureChanged(
  forumOrigin: string | undefined,
  topicId: number
) {
  postToHost(forumOrigin, { type: 'embed:adventure-changed', topicId });
}

export const FORUM_MSG_SOURCE = 'ifdb-forum';

/**
 * Whether a message event is the forum telling this panel that the adventure
 * of `topicId` changed (the forum page owns the only SSE stream and forwards
 * it). Strict on purpose: the forum's origin, the parent window itself, our
 * protocol marker, the type and the topic. Pure, so it is testable.
 */
export function isForumAdventureChange(
  event: { origin: string; source: unknown; data: unknown },
  forumOrigin: string | undefined,
  parent: unknown,
  topicId: number
): boolean {
  if (!forumOrigin || event.origin !== forumOrigin) return false;
  if (!parent || event.source !== parent) return false;
  const data = event.data as {
    source?: unknown;
    type?: unknown;
    topicId?: unknown;
  } | null;
  if (!data || typeof data !== 'object') return false;
  return (
    data.source === FORUM_MSG_SOURCE &&
    data.type === 'forum:adventure-changed' &&
    data.topicId === topicId
  );
}
