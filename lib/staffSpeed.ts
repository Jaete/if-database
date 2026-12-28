/**
 * The walking and other speeds the staff sets on a sheet
 * (`creation.staffSpeed`): validation, what reaches `combat.speed` and the
 * audit text. Pure.
 */

import { parseSpeed, type ISpeedSpec } from './raceRules';

export const SPEED_MODES = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

export type TStaffSpeedCheck =
  /** `null` clears the staff speed. */
  { ok: true; speed: ISpeedSpec | null } | { ok: false };

/** 0 is kept: it removes the mode. `null` or `{}` clears everything. */
export function parseStaffSpeed(raw: unknown): TStaffSpeedCheck {
  if (raw === null || raw === undefined) return { ok: true, speed: null };
  if (!isRecord(raw)) return { ok: false };
  const speed: ISpeedSpec = {};
  for (const mode of SPEED_MODES) {
    const value = raw[mode];
    if (value === undefined || value === null) continue;
    const meters = Number(value);
    if (!Number.isFinite(meters) || meters < 0 || meters > 1000) {
      return { ok: false };
    }
    speed[mode] = meters;
  }
  return { ok: true, speed: Object.keys(speed).length > 0 ? speed : null };
}

export const sameStaffSpeed = (a?: ISpeedSpec | null, b?: ISpeedSpec | null) =>
  SPEED_MODES.every((mode) => a?.[mode] === b?.[mode]);

const BARE_METERS = /^\s*(\d+(?:[.,]\d+)?)\s*(?:m|metros?)?\.?\s*$/i;

/**
 * A speed typed as text, as the mode by mode object. A bare number is walking;
 * anything longer keeps the whole sentence in `note`, so nothing is lost.
 */
function fromText(text: string): Record<string, unknown> {
  const bare = BARE_METERS.exec(text);
  if (bare) return { walk: Number(bare[1].replace(',', '.')) };
  return { ...parseSpeed(text), note: text.trim() };
}

/**
 * `combat.speed` of a sheet that is not recalculated: only the modes whose
 * staff value changed take the calculated one (race plus staff), so numbers
 * adjusted by hand in the other modes stay. A sheet without speed gets the
 * whole calculation. `undefined` means no speed at all.
 *
 * A mode the new staff value no longer defines is only removed when the race
 * has a calculation and the sheet still holds the old staff number; otherwise
 * what is there may have been typed by hand, and stays. A speed stored as text
 * is returned untouched unless some mode actually changes.
 */
export function applyStaffSpeed(
  current: unknown,
  computed: ISpeedSpec,
  previous: ISpeedSpec | null | undefined,
  next: ISpeedSpec | null
): unknown {
  const filled = Object.keys(computed).length > 0;
  const text =
    typeof current === 'number' || typeof current === 'string'
      ? String(current).trim()
      : '';
  const base = text ? fromText(text) : current;
  if (!isRecord(base) || Object.keys(base).length === 0) {
    return filled ? computed : current;
  }
  const hasRaceSpeed = SPEED_MODES.some((mode) => computed[mode] !== undefined);
  const out: Record<string, unknown> = { ...base };
  let touched = false;
  for (const mode of SPEED_MODES) {
    if (previous?.[mode] === next?.[mode]) continue;
    const value = computed[mode];
    if (value === undefined) {
      const removedByZero = next?.[mode] === 0;
      const isStaffValue = hasRaceSpeed && base[mode] === previous?.[mode];
      if (!removedByZero && !isStaffValue) continue;
    }
    if (out[mode] === value) continue;
    touched = true;
    if (value === undefined) delete out[mode];
    else out[mode] = value;
  }
  if (text && !touched) return current;
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The stored speed of a finished sheet after its race choice changes: a mode
 * moves from the old calculation to the new one only while it still holds the
 * old number, so what was adjusted by hand stays. `null` when nothing changes.
 */
export function applyRaceSpeed(
  current: unknown,
  before: ISpeedSpec,
  after: ISpeedSpec
): Record<string, unknown> | null {
  if (!isRecord(current)) return null;
  const out: Record<string, unknown> = { ...current };
  let touched = false;
  for (const mode of SPEED_MODES) {
    if (before[mode] === after[mode] || current[mode] !== before[mode]) {
      continue;
    }
    touched = true;
    if (after[mode] === undefined) delete out[mode];
    else out[mode] = after[mode];
  }
  return touched ? out : null;
}

const MODE_NAMES: Record<(typeof SPEED_MODES)[number], string> = {
  walk: 'terra',
  fly: 'voo',
  swim: 'natação',
  climb: 'escalada',
  burrow: 'escavação',
};

const speedText = (speed: ISpeedSpec | null | undefined) =>
  speed
    ? SPEED_MODES.filter((mode) => speed[mode] !== undefined)
        .map((mode) => `${MODE_NAMES[mode]} ${speed[mode]} m`)
        .join(', ')
    : null;

/**
 * The audit line. `creation` never leaves the audit read, so the path is its
 * own root: owner and staff see it, visitors do not.
 */
export const staffSpeedChange = (
  before: ISpeedSpec | null | undefined,
  after: ISpeedSpec | null
) => ({
  path: 'staffSpeed',
  label: 'Deslocamento definido pela staff',
  before: speedText(before),
  after: speedText(after),
});
