import type { PortalViewer } from '../db/portal/portal';

// App embeds a menu item can open in a modal, the same set the forum's
// class-modal.js opens. The path is never read from content: only the key.
export const PORTAL_VIEWERS: Record<
  PortalViewer,
  { label: string; path: string }
> = {
  classes: { label: 'Classes', path: '/embed/classes' },
  'class-or-spell': {
    label: 'Classes e Escolas Mágicas',
    path: '/embed/class-or-spell',
  },
  spells: { label: 'Grimório', path: '/embed/spells' },
  races: { label: 'Raças', path: '/embed/races' },
  pantheon: { label: 'Divindades', path: '/embed/pantheon' },
};

export const PORTAL_VIEWER_KEYS = Object.keys(PORTAL_VIEWERS) as PortalViewer[];

export const isPortalViewer = (v: unknown): v is PortalViewer =>
  typeof v === 'string' && Object.hasOwn(PORTAL_VIEWERS, v);
