// Validation of the home screen content: strict to write, tolerant to read. Pure.
import type {
  HomePlateKey,
  IHomeContent,
  IHomePlate,
  IPoint,
} from '../db/home/home';
import {
  HOME_DEFAULTS,
  HOME_FOCUS_LIMITS,
  HOME_PLATE_KEYS,
  HOME_PLATE_LIMITS,
} from './homeContent';
import { isPortalImage } from './portalValidate';

export interface IHomeError {
  path: string;
  message: string;
}

export type HomeValidation =
  { ok: true; content: IHomeContent } | { ok: false; errors: IHomeError[] };

type Limits = typeof HOME_PLATE_LIMITS | typeof HOME_FOCUS_LIMITS;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Reads the content collecting every problem. Each invalid part falls back to
 * the default, so the returned content is always renderable.
 */
function parse(input: unknown) {
  const errors: IHomeError[] = [];
  const fail = (path: string, message: string) => {
    errors.push({ path, message });
  };

  const object = (value: unknown, path: string, keys: readonly string[]) => {
    if (!isRecord(value)) {
      fail(path, 'Precisa ser um objeto.');
      return {} as Record<string, unknown>;
    }
    for (const key of Object.keys(value)) {
      if (!keys.includes(key)) {
        fail(path ? `${path}.${key}` : key, 'Campo desconhecido.');
      }
    }
    return value;
  };

  const coordinate = (
    value: unknown,
    path: string,
    { min, max }: { min: number; max: number },
    fallback: number
  ) => {
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < min ||
      value > max
    ) {
      fail(path, `Precisa ser um número entre ${min} e ${max}.`);
      return fallback;
    }
    return Math.round(value * 10) / 10;
  };

  const point = (
    value: unknown,
    path: string,
    limits: Limits,
    fallback: IPoint
  ): IPoint => {
    const o = object(value, path, ['x', 'y']);
    return {
      x: coordinate(o.x, `${path}.x`, limits.x, fallback.x),
      y: coordinate(o.y, `${path}.y`, limits.y, fallback.y),
    };
  };

  const plate = (
    value: unknown,
    path: string,
    fallback: IHomePlate
  ): IHomePlate => {
    const o = object(value, path, ['x', 'y', 'tip']);
    if (o.tip !== undefined && o.tip !== 'up' && o.tip !== 'down') {
      fail(`${path}.tip`, 'A ponta aponta para cima ou para baixo.');
    }
    return {
      ...point({ x: o.x, y: o.y }, path, HOME_PLATE_LIMITS, fallback),
      // Down is the default and is not stored.
      ...(o.tip === 'up' ? { tip: 'up' as const } : {}),
    };
  };

  const root = object(input, '', ['schemaVersion', 'background', 'plates']);
  if (root.schemaVersion !== 1) {
    fail('schemaVersion', 'Versão do conteúdo não reconhecida.');
  }

  const background = object(root.background, 'background', [
    'image',
    'focus',
    'focusMobile',
  ]);
  const fallback = HOME_DEFAULTS.background;
  let image = fallback.image;
  if (isPortalImage(background.image)) image = background.image;
  else {
    fail(
      'background.image',
      'Imagem inválida: use uma arte do portal ou um envio.'
    );
  }

  const rawPlates = object(root.plates, 'plates', HOME_PLATE_KEYS);
  const plates = {} as Record<HomePlateKey, IHomePlate>;
  for (const key of HOME_PLATE_KEYS) {
    plates[key] = plate(
      rawPlates[key],
      `plates.${key}`,
      HOME_DEFAULTS.plates[key]
    );
  }

  const content: IHomeContent = {
    schemaVersion: 1,
    background: {
      image,
      focus: point(
        background.focus,
        'background.focus',
        HOME_FOCUS_LIMITS,
        fallback.focus
      ),
      focusMobile: point(
        background.focusMobile,
        'background.focusMobile',
        HOME_FOCUS_LIMITS,
        fallback.focusMobile
      ),
    },
    plates,
  };

  return { content, errors };
}

/** For writing: any missing, unknown or out-of-range field rejects it. */
export function validateHomeContent(input: unknown): HomeValidation {
  const { content, errors } = parse(input);
  return errors.length ? { ok: false, errors } : { ok: true, content };
}

/** For reading: never fails; what is missing or invalid comes from the default. */
export function readHomeContent(input: unknown): IHomeContent {
  return parse(input).content;
}
