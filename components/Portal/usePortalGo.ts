'use client';

import type { MouseEvent } from 'react';

import { appLinkPath } from '@/lib/forumSession';

/**
 * Click handler for the portal root. A plain left click on a link to a page of
 * the app, by a logged-in visitor inside the forum bridge, is handed to the
 * forum page (`go`), which trades the login for a ticket and navigates the top
 * window. Everything else (logged out, outside the forum, modified click,
 * other origins) keeps the browser's own behaviour.
 */
export function usePortalGo(relay: boolean, go: (path: string) => void) {
  return (event: MouseEvent<HTMLElement>) => {
    if (!relay || event.defaultPrevented) return;
    if (event.button !== 0) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    const target = event.target;
    if (!(target instanceof Element)) return;
    const anchor = target.closest('a[href]');
    if (!(anchor instanceof HTMLAnchorElement)) return;
    if (anchor.hasAttribute('download')) return;
    // In-page anchors ("#inicio") and links back to this very page stay put.
    const url = new URL(anchor.href);
    if (
      url.pathname === window.location.pathname &&
      url.search === window.location.search
    ) {
      return;
    }
    // Links to the app are authored as absolute URLs, which the portal opens
    // in a new tab; the relay deliberately replaces that for the logged in.
    const path = appLinkPath(anchor.href, window.location.origin);
    if (!path) return;
    event.preventDefault();
    go(path);
  };
}
