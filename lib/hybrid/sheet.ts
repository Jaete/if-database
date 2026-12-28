/**
 * What a point-based mixed character gets on the sheet, out of the evaluation
 * of the choice: speeds, biology, languages and creation grants. Pure, shared
 * by client and server. Attribute bonuses are `hybridBonus` in `raceRules`.
 */

import type {
  IHybridRow,
  IHybridSpeed,
} from '../../db/hybridMatrix/hybridRow.d';
import type { ICitizenRaceChoice } from '../../db/citizens/citizen.d';
import {
  effectiveSpeedText,
  effectiveSubrace,
  isMixed,
  parseCreationGrants,
  parseSpeed,
  profileLanguages,
  racialGrants,
  raceSpeed,
  type IGrantEntry,
  type IRaceRulesInput,
  type ISpeedChoice,
  type ISpeedSpec,
} from '../raceRules';
import type { ICreationGrantPicks } from '../creation';
import { matrixKey } from './matrix';
import {
  evaluateHybrid,
  hybridPointsOf,
  type IHybridOrigin,
  type IHybridIssue,
  type IHybridProfile,
  type IHybridRace,
  type IHybridResult,
} from './rules';

export interface IHybridBook {
  races: Map<string, IHybridRace>;
  rows: IHybridRow[];
}

const MODES = ['walk', 'fly', 'swim', 'climb', 'burrow'] as const;

const dominantOf = (origins: IHybridOrigin[]) =>
  origins.find((o) => o.dominant);

const subraceOf = (origin: IHybridOrigin) =>
  origin.race.subraces.find((s) => s.slug === origin.subrace);

/** A profile field of an origin: the sub-race's, or else the race's. */
export const originField = (
  origin: IHybridOrigin,
  field: Exclude<keyof IHybridProfile, 'creationGrants'>
): string | undefined =>
  subraceOf(origin)?.[field]?.trim() || origin.race[field]?.trim() || undefined;

/**
 * The walking speed of the dominant anatomy. A sub-race number that equals the
 * one of its own speed trait comes from that trait: then the matrix's default
 * for who lacks it is used, or else the race's.
 */
function biologicalSpeed(
  origin: IHybridOrigin,
  rows: IHybridRow[]
): Pick<ISpeedSpec, 'walk' | 'note'> {
  const mine = rows.filter(
    (r) => r.race === origin.race.slug && r.subrace === origin.subrace
  );
  const exclusive = new Set(
    mine
      .flatMap((r) => [r.speed, ...Object.values(r.optionSpeed ?? {})])
      .map((speed) => speed?.walk)
      .filter((walk): walk is number => walk !== undefined)
  );
  const sub = parseSpeed(subraceOf(origin)?.speed);
  const own = sub.walk !== undefined && !exclusive.has(sub.walk);
  const walk = own
    ? sub.walk
    : (mine.find((r) => r.baseWalk !== undefined)?.baseWalk ??
      parseSpeed(origin.race.speed).walk);
  const note = parseSpeed(effectiveSpeedText(origin.race, origin.subrace)).note;
  return {
    ...(walk !== undefined ? { walk } : {}),
    ...(note ? { note } : {}),
  };
}

/** Staff values win mode by mode; 0 removes the mode. */
export function mergeStaffSpeed(
  computed: ISpeedSpec,
  staff?: ISpeedSpec | null
): ISpeedSpec {
  const out: ISpeedSpec = { ...computed, ...(staff ?? {}) };
  for (const mode of MODES) if (!out[mode]) delete out[mode];
  return out;
}

/**
 * The greatest value of each mode, never summed: walking counts the dominant
 * anatomy and the held speed traits; the other modes only the traits. An inert
 * trait, or one waiting for the staff because of anatomy, gives nothing.
 */
export function hybridSpeed(
  result: IHybridResult,
  rows: IHybridRow[],
  staffSpeed?: ISpeedSpec | null
): ISpeedSpec {
  const dominant = dominantOf(result.origins);
  const out: ISpeedSpec = dominant ? biologicalSpeed(dominant, rows) : {};
  const take = (speed: IHybridSpeed | undefined) => {
    for (const mode of MODES) {
      const value = speed?.[mode];
      if (value !== undefined) out[mode] = Math.max(out[mode] ?? 0, value);
    }
  };
  for (const held of result.traits) {
    if (!held.effective || held.pendingAnatomy) continue;
    take(held.row?.speed);
    take(held.row?.optionSpeed?.[held.option ?? '']);
  }
  return mergeStaffSpeed(out, staffSpeed);
}

/**
 * The speed of a sheet: the race's (or both origins', point-based), then the
 * staff's.
 */
export function sheetSpeed(
  race: (IRaceRulesInput & { speed?: string }) | null | undefined,
  choice: { subrace?: unknown; traitOptions?: unknown } | null | undefined,
  hybrid: { result: IHybridResult; book: IHybridBook } | undefined,
  staffSpeed?: ISpeedSpec | null
): ISpeedSpec {
  if (hybrid) {
    return hybridSpeed(hybrid.result, hybrid.book.rows, staffSpeed);
  }
  const subrace = choice?.subrace;
  const computed = raceSpeed(
    race ?? undefined,
    race
      ? effectiveSubrace(
          race,
          typeof subrace === 'string' ? subrace : undefined
        )
      : undefined,
    Array.isArray(choice?.traitOptions)
      ? (choice.traitOptions as ISpeedChoice['traitOptions'])
      : undefined
  );
  return staffSpeed ? mergeStaffSpeed(computed, staffSpeed) : computed;
}

export const NO_WALKING_SPEED_MESSAGE =
  'Deslocamento terrestre sem definição: a staff confirma na ficha.';

/**
 * Warns when the dominant anatomy and the held traits give no walking number.
 * Silent while the dominant origin or its sub-race is still to be chosen.
 */
export function hybridSpeedIssue(
  result: IHybridResult,
  rows: IHybridRow[],
  staffSpeed?: ISpeedSpec | null
): IHybridIssue | null {
  const dominant = dominantOf(result.origins);
  if (!dominant) return null;
  if (!dominant.subrace && dominant.race.subraces.length > 0) return null;
  if (hybridSpeed(result, rows, staffSpeed).walk !== undefined) return null;
  return {
    level: 'warning',
    step: 'sangue',
    message: NO_WALKING_SPEED_MESSAGE,
  };
}

const MODE_TEXT: Record<(typeof MODES)[number], string> = {
  walk: 'em terra',
  fly: 'em voo',
  swim: 'de natação',
  climb: 'de escalada',
  burrow: 'de escavação',
};

/** The speed as the sentence `parseSpeed` and the lineage plate read. */
export function speedSentence(speed: ISpeedSpec): string | undefined {
  const modes = MODES.filter((mode) => speed[mode] !== undefined);
  if (modes.length === 0) return speed.note;
  const onlyWalk = modes.length === 1 && modes[0] === 'walk';
  const pieces = modes.map((mode) => {
    const meters = `${String(speed[mode]).replace('.', ',')} metros`;
    return onlyWalk ? meters : `${meters} ${MODE_TEXT[mode]}`;
  });
  return [`Seu deslocamento base é de ${pieces.join(' e ')}.`, speed.note]
    .filter(Boolean)
    .join(' ');
}

/** Size, maturity and longevity follow the dominant origin; display only. */
export function hybridBiology(result: IHybridResult) {
  const dominant = dominantOf(result.origins);
  if (!dominant) return {};
  return {
    size: originField(dominant, 'size'),
    maturity: originField(dominant, 'maturity'),
    longevity: originField(dominant, 'longevity'),
  };
}

/** The union of both origins; an origin that says nothing speaks Comum. */
export function hybridLanguages(result: IHybridResult): string[] {
  const union = result.origins.flatMap((origin) => {
    const sub = profileLanguages(subraceOf(origin));
    const own = sub.length > 0 ? sub : profileLanguages(origin.race);
    return own.length > 0 ? own : ['Comum'];
  });
  return union.length > 0 ? [...new Set(union)] : ['Comum'];
}

/**
 * The mixed race's own block plus the `grants` of every trait that works. A
 * repeated skill is left repeated: the managed rules count it once.
 */
export function hybridGrants(
  mixedRace: Pick<IHybridRace, 'creationGrants'>,
  result: IHybridResult
): IGrantEntry[] {
  const seen = new Set<string>();
  return [
    ...parseCreationGrants(mixedRace.creationGrants),
    ...result.traits.flatMap((held) => {
      const key = matrixKey(held.ref);
      if (!held.effective || held.pendingAnatomy || seen.has(key)) return [];
      seen.add(key);
      return parseCreationGrants(held.row?.grants).map((entry) => ({
        ...entry,
        label: entry.label ?? held.ref.name,
      }));
    }),
  ];
}

/**
 * Every creation grant of a race and choice: the single entry point for both
 * kinds of race. A mixed race with no budget gives only its own block.
 */
export function racialGrantsFor(
  race: (IRaceRulesInput & Pick<IHybridRace, 'choiceRules'>) | undefined,
  choice: ICitizenRaceChoice | undefined,
  book: IHybridBook
): IGrantEntry[] {
  if (!race) return [];
  const points = hybridPointsOf(race);
  if (!isMixed(race) || points === null) {
    return racialGrants(race, effectiveSubrace(race, choice?.subrace));
  }
  return hybridGrants(race, evaluateHybrid({ choice, ...book, points }));
}

type TPositional = Pick<ICreationGrantPicks, 'skills' | 'versatile'>;

const entryKey = (entry: IGrantEntry) =>
  [entry.kind, entry.label ?? '', ...(entry.only ?? [])].join('|');

/** The picks of each entry of a kind, sliced in the entries' order. */
function slicesOf<T>(
  entries: readonly IGrantEntry[],
  kind: IGrantEntry['kind'],
  list: T[]
) {
  const out = new Map<string, T[][]>();
  let at = 0;
  for (const entry of entries) {
    if (entry.kind !== kind) continue;
    const key = entryKey(entry);
    out.set(key, [...(out.get(key) ?? []), list.slice(at, at + entry.n)]);
    at += entry.n;
  }
  return out;
}

/**
 * Skill and versatile picks are stored by position. When the grants change,
 * each entry keeps its own picks, those of a gone entry are dropped and the
 * rest is put back in the new order. Skills have no empty slot: with closed
 * lists, what comes after an incomplete entry is dropped instead of sliding
 * into it.
 */
export function realignGrantPicks<T extends TPositional>(
  picks: T,
  before: readonly IGrantEntry[],
  after: readonly IGrantEntry[]
): T {
  const signature = (entries: readonly IGrantEntry[]) =>
    JSON.stringify(entries.map((e) => [entryKey(e), e.n]));
  if (signature(before) === signature(after)) return picks;

  const oldSkills = slicesOf(before, 'skills', picks.skills);
  const closed = after.some((e) => e.kind === 'skills' && e.only?.length);
  const skills: string[] = [];
  for (const entry of after) {
    if (entry.kind !== 'skills') continue;
    const mine = (oldSkills.get(entryKey(entry))?.shift() ?? []).slice(
      0,
      entry.n
    );
    skills.push(...mine);
    if (closed && mine.length < entry.n) break;
  }

  const empty = { kind: 'skill' as const, value: '' };
  const oldVersatile = slicesOf(before, 'versatile', picks.versatile);
  const versatile = after.flatMap((entry) => {
    if (entry.kind !== 'versatile') return [];
    const mine = oldVersatile.get(entryKey(entry))?.shift() ?? [];
    return Array.from({ length: entry.n }, (_, i) => mine[i] ?? empty);
  });
  while (versatile.at(-1)?.kind === 'skill' && !versatile.at(-1)?.value) {
    versatile.pop();
  }

  return { ...picks, skills, versatile };
}
