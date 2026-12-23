// No 'use server': server-only, it reads the confidential matrix.

import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import type { ICreationState } from '../db/players/player.d';
import { sheetSpeed } from '../lib/hybrid/sheet';
import {
  applyStaffSpeed,
  parseStaffSpeed,
  sameStaffSpeed,
  staffSpeedChange,
} from '../lib/staffSpeed';
import { loadHybrid } from './hybridSheet.service';
import {
  PlayerSheetError,
  prepareSheetLinksWrite,
  type IStoredSheetLinks,
} from './playerSheetLinks.service';
import { getRaceCatalog } from './race.service';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

type Doc = Record<string, unknown>;

const isRecord = (v: unknown): v is Doc =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * What a staff save with `fields.staffSpeed` writes besides the other fields,
 * for a sheet that is not recalculated. `sheet` is the raw stored document.
 * When the save carries `combat`, the speed goes inside `data.combat` (Mongo
 * refuses a path and its parent in the same write). `null` when the staff
 * speed did not change.
 */
export async function planStaffSpeed(
  sheet: Doc,
  data: Doc,
  raw: unknown
): Promise<{
  set: Doc;
  unset: Doc;
  change: ReturnType<typeof staffSpeedChange>;
} | null> {
  const check = parseStaffSpeed(raw);
  if (!check.ok) throw new PlayerSheetError('Deslocamento inválido.');
  const previous = (sheet.creation as ICreationState | undefined)?.staffSpeed;
  const next = check.speed;
  if (sameStaffSpeed(previous, next)) return null;

  // The race as this same save will leave it.
  const link: Doc = {};
  for (const key of ['raceId', 'raceChoice', 'race']) {
    if (key in data) link[key] = data[key];
  }
  if (Object.keys(link).length > 0) {
    await prepareSheetLinksWrite(sheet as IStoredSheetLinks, link, {
      isStaff: true,
    });
  }
  const raceId = String(('raceId' in link ? link : sheet).raceId ?? '');
  const choice = ('raceChoice' in link ? link : sheet).raceChoice as
    ICitizenRaceChoice | null | undefined;
  const [race] = OBJECT_ID.test(raceId)
    ? await getRaceCatalog({ _id: raceId })
    : [];
  const engine = await loadHybrid(race, choice ?? undefined);
  const computed = sheetSpeed(race, choice?.subrace, engine, next);

  const combat = isRecord(data.combat) ? data.combat : null;
  const stored = isRecord(sheet.combat) ? sheet.combat.speed : undefined;
  const current = combat?.speed ?? stored;
  const speed = applyStaffSpeed(current, computed, previous, next);

  const set: Doc = next ? { 'creation.staffSpeed': next } : {};
  const unset: Doc = next ? {} : { 'creation.staffSpeed': '' };
  if (combat) {
    const merged: Doc = { ...combat, speed };
    if (speed === undefined) delete merged.speed;
    data.combat = merged;
  } else if (speed === undefined) {
    if (current !== undefined) unset['combat.speed'] = '';
  } else if (speed !== current) {
    set['combat.speed'] = speed;
  }
  return { set, unset, change: staffSpeedChange(previous, next) };
}
