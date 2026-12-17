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
