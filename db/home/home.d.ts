// One plate per navigation group of the home screen.
export type HomePlateKey =
  'mundo' | 'personagens' | 'compendio' | 'conta' | 'admin';

/** Percentages (0–100, one decimal) of the frame, not of the image. */
export interface IPoint {
  x: number;
  y: number;
}

export interface IHomePlate extends IPoint {
  /** Side the marker tip points to; absent means down. */
  tip?: 'up';
}

export interface IHomeBackground {
  image: string;
  /** `object-position` of the art on wide and on narrow screens. */
  focus: IPoint;
  focusMobile: IPoint;
}

export interface IHomeContent {
  schemaVersion: 1;
  background: IHomeBackground;
  plates: Record<HomePlateKey, IHomePlate>;
}
