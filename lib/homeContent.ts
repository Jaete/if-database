// Contract constants and defaults of the home screen. Pure.
import type { HomePlateKey, IHomeContent } from '../db/home/home';

export const HOME_PLATE_KEYS: readonly HomePlateKey[] = [
  'mundo',
  'personagens',
  'compendio',
  'conta',
  'admin',
];

// Plates keep a margin from the edges; the art focus may use the whole range.
export const HOME_PLATE_LIMITS = {
  x: { min: 2, max: 98 },
  y: { min: 10, max: 100 },
} as const;

export const HOME_FOCUS_LIMITS = {
  x: { min: 0, max: 100 },
  y: { min: 0, max: 100 },
} as const;

export const HOME_LOGO = '/portal/isekai-logo.webp';

export const HOME_DEFAULTS: IHomeContent = {
  schemaVersion: 1,
  background: {
    image: '/portal/hero.webp',
    focus: { x: 66, y: 0 },
    focusMobile: { x: 62, y: 0 },
  },
  plates: {
    mundo: { x: 15.9, y: 73 },
    personagens: { x: 52.2, y: 67 },
    compendio: { x: 74.9, y: 40 },
    conta: { x: 94.3, y: 69 },
    admin: { x: 91.6, y: 17.6 },
  },
};
