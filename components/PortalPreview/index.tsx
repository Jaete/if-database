'use client';

import { useEffect, useState } from 'react';
import type { IPortalContent } from '@/db/portal/portal';
import type { IForumOnlineSnapshot } from '@/lib/forumOnline';
import type { PortalFeedSnapshots } from '@/lib/portalFeeds';
import { applyPortalFeeds } from '@/lib/portalFeedApply';
import { PORTAL_CONTENT } from '@/lib/portalContent';
import { sanitizePortalContent } from '@/lib/portalValidate';
import Portal from '../Portal';

interface IProps {
  /** The saved draft: what shows until the panel sends something newer. */
  initialContent: IPortalContent;
  /** Forum snapshots loaded on the server, to fill automatic blocks. */
  feeds: PortalFeedSnapshots;
  /** "Who is online" snapshot loaded on the server (null: no data). */
  online: IForumOnlineSnapshot | null;
  forumOrigin: string;
  previewLabel: string;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * What the panel sends is the form as it is, maybe incomplete. The tolerant
 * reader fixes what it can; when it gives up (it returns the built-in page),
 * the rows are shown as typed, minus empty slots, so the preview never jumps to
 * an unrelated page while someone types.
 */
function readDraft(raw: unknown): IPortalContent | null {
  if (!isRecord(raw) || !Array.isArray(raw.rows)) return null;
  const safe = sanitizePortalContent(raw);
  if (safe !== PORTAL_CONTENT) return safe;
  const rows = raw.rows
    // A malformed row is skipped instead of throwing in the listener.
    .filter(
      (row): row is IPortalContent['rows'][number] =>
        isRecord(row) && Array.isArray(row.blocks)
    )
    .map((row) => ({ ...row, blocks: row.blocks.filter((b) => b !== null) }))
    .filter((row) => row.blocks.length > 0);
  return rows.length > 0
    ? ({ ...raw, rows } as unknown as IPortalContent)
    : null;
}

/**
 * Preview of the draft. Inside the panel's iframe it listens to `postMessage`
 * from the SAME origin and parent only, so the page shows the draft live while
 * the editor types. Opened alone, it just shows the saved draft.
 */
const PortalPreview = ({
  initialContent,
  feeds,
  online,
  forumOrigin,
  previewLabel,
}: IProps) => {
  const [content, setContent] = useState(initialContent);

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== window.parent || window.parent === window) return;
      const data: unknown = event.data;
      if (!isRecord(data)) return;
      if (data.type === 'portal-preview:content') {
        const next = readDraft(data.content);
        if (next) setContent(next);
      } else if (
        data.type === 'portal-preview:focus' &&
        typeof data.id === 'string'
      ) {
        document.getElementById(data.id)?.scrollIntoView({ block: 'start' });
      }
    };
    window.addEventListener('message', listener);
    // Tells the panel it can send the current form.
    if (window.parent !== window) {
      window.parent.postMessage(
        { type: 'portal-preview:ready' },
        window.location.origin
      );
    }
    return () => window.removeEventListener('message', listener);
  }, []);

  return (
    <Portal
      content={applyPortalFeeds(content, feeds, online)}
      forumOrigin={forumOrigin}
      previewLabel={previewLabel}
    />
  );
};

export default PortalPreview;
