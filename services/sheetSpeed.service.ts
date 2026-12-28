// No 'use server': server-only, it reads the confidential matrix.

import type { ICitizenRaceChoice } from '../db/citizens/citizen.d';
import type { ICreationState } from '../db/players/player.d';
import { sheetSpeed } from '../lib/hybrid/sheet';
import { isMixed } from '../lib/raceRules';
import {
  applyRaceSpeed,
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

/** The race and choice of a sheet as this save (`data`) will leave them. */
async function raceAfter(sheet: Doc, data: Doc) {
  const link: Doc = {};
  for (const key of ['raceId', 'raceChoice', 'race']) {
    if (key in data) link[key] = data[key];
  }
  if (Object.keys(link).length > 0) {
    await prepareSheetLinksWrite(sheet as IStoredSheetLinks, link, {
      isStaff: true,
    });
  }
  return raceOf({
    raceId: ('raceId' in link ? link : sheet).raceId,
    raceChoice: ('raceChoice' in link ? link : sheet).raceChoice,
  });
}

async function raceOf(sheet: Doc) {
  const raceId = String(sheet.raceId ?? '');
  const choice = sheet.raceChoice as ICitizenRaceChoice | null | undefined;
  const [race] = OBJECT_ID.test(raceId)
    ? await getRaceCatalog({ _id: raceId })
    : [];
  return { race, choice };
}

/**
 * The new `combat.speed` of a finished sheet when this save changes its race
 * choice ("Aviano Terrestre"), or `null` when it stays. A speed typed in the
 * same save wins. Mixed races are left to the staff, as before.
 */
async function planRaceSpeed(sheet: Doc, data: Doc): Promise<Doc | null> {
  if (!('raceChoice' in data) && !('raceId' in data)) return null;
  const stored = isRecord(sheet.combat) ? sheet.combat.speed : undefined;
  const typed = isRecord(data.combat) ? data.combat.speed : undefined;
  if (typed !== undefined && JSON.stringify(typed) !== JSON.stringify(stored)) {
    return null;
  }
  const [before, after] = await Promise.all([
    raceOf(sheet),
    raceAfter(sheet, data),
  ]);
  if (!before.race || !after.race) return null;
  if (isMixed(before.race) || isMixed(after.race)) return null;
  const staff = (sheet.creation as ICreationState | undefined)?.staffSpeed;
  return applyRaceSpeed(
    stored,
    sheetSpeed(before.race, before.choice, undefined, staff),
    sheetSpeed(after.race, after.choice, undefined, staff)
  );
}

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
  const { race, choice } = await raceAfter(sheet, data);
  const engine = await loadHybrid(race, choice ?? undefined);
  const computed = sheetSpeed(race, choice, engine, next);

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

/**
 * Everything a staff save does to the speed of a finished sheet: the race
 * choice first, then the speed the staff set, which wins.
 */
export async function planSheetSpeed(
  sheet: Doc,
  data: Doc,
  fields: Doc
): Promise<{
  set: Doc;
  unset: Doc;
  change?: ReturnType<typeof staffSpeedChange>;
}> {
  const speed = await planRaceSpeed(sheet, data);
  const set: Doc = {};
  let base = sheet;
  if (speed) {
    // Mongo refuses a path and its parent in the same write.
    if (isRecord(data.combat)) data.combat = { ...data.combat, speed };
    else set['combat.speed'] = speed;
    base = {
      ...sheet,
      combat: { ...(isRecord(sheet.combat) ? sheet.combat : {}), speed },
    };
  }
  const staff =
    'staffSpeed' in fields
      ? await planStaffSpeed(base, data, fields.staffSpeed)
      : null;
  if (!staff) return { set, unset: {} };
  if ('combat.speed' in staff.unset) delete set['combat.speed'];
  return {
    set: { ...set, ...staff.set },
    unset: staff.unset,
    change: staff.change,
  };
}
