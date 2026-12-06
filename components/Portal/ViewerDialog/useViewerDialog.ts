'use client';

import { useEffect, useRef, useState } from 'react';

import type { PortalViewer } from '@/db/portal/portal';

import { PORTAL_VIEWERS } from '@/lib/portalViewers';

// The portal's forced theme (`?tema=` on its own URL) goes on to the embed.
function viewerSrc(viewer: PortalViewer): string {
  const theme = document.documentElement.dataset.theme;
  const tema =
    theme === 'light' ? '?tema=claro' : theme === 'dark' ? '?tema=escuro' : '';
  return PORTAL_VIEWERS[viewer].path + tema;
}

export function useViewerDialog(
  viewer: PortalViewer | null,
  onClose: () => void
) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const src = viewer ? viewerSrc(viewer) : null;
  // Both are keyed by the src they belong to, so a new opening starts clean.
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [innerSrc, setInnerSrc] = useState<string | null>(null);

  // The native dialog is the source of truth for open/closed (Esc closes it
  // and onClose syncs the state back).
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (viewer && !dialog.open) dialog.showModal();
    else if (!viewer && dialog.open) dialog.close();
  }, [viewer]);

  // The page behind stays still while the embed is open.
  useEffect(() => {
    if (!viewer) return;
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => {
      root.style.overflow = previous;
    };
  }, [viewer]);

  // With focus inside the iframe, Esc never reaches this document; the embed
  // relays it (EmbedCloseBridge). Only from this origin AND this frame.
  useEffect(() => {
    if (!src) return;
    const onMessage = (event: MessageEvent) => {
      const data = event.data;
      if (!data || data.source !== 'ifdb-embed') return;
      if (event.origin !== window.location.origin) return;
      if (event.source !== frameRef.current?.contentWindow) return;
      if (data.type === 'modal:inner') {
        setInnerSrc(data.open === true ? src : null);
      } else if (data.type === 'modal:close') {
        onClose();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [src, onClose]);

  return {
    dialogRef,
    frameRef,
    src,
    label: viewer ? PORTAL_VIEWERS[viewer].label : '',
    loaded: src !== null && loadedSrc === src,
    // A modal of the embed itself fills the iframe and has its own X in the
    // same corner: ours steps aside until it closes.
    inner: src !== null && innerSrc === src,
    onLoad: () => setLoadedSrc(src),
  };
}
