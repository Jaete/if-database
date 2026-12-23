'use client';

import { useEffect, useState } from 'react';
import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '@/db/citizens/citizen.d';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import {
  builderNotes,
  cleanChoice,
  doneParts,
  dropGrant,
  evaluateChoice,
  type IBuilderBook,
  type TBuilderPart,
} from '@/lib/hybrid/builder';
import { builderRaces } from '@/lib/hybrid/client';
import { hybridPointsOf } from '@/lib/hybrid/rules';
import type { ISpeedSpec } from '@/lib/raceRules';
import { sheetSounds } from '@/lib/sheetSounds';
import { SPEED_MODES } from '@/lib/staffSpeed';
import { loadRaceCatalog } from '../../catalogs';
import type { IHybridBuilderAdapter, IHybridRows } from './adapter';

type TSlots = [string | null, string | null];

interface IOriginPick {
  index: 0 | 1;
  slug: string;
}

/** Keeps each origin on the side it was chosen, even while alone. */
function placeSlots(order: TSlots, parents: string[]): TSlots {
  const out = order.map((slug) =>
    slug && parents.includes(slug) ? slug : null
  ) as TSlots;
  for (const slug of parents) {
    const free = out.indexOf(null);
    if (!out.includes(slug) && free >= 0) out[free] = slug;
  }
  return out;
}

interface IMatrix extends IHybridRows {
  /** Races whose rows were already asked for. */
  loaded: string[];
}

async function fetchMatrix(
  fetchRows: IHybridBuilderAdapter['fetchRows'],
  origins: string[],
  asked: string[]
): Promise<IMatrix> {
  const body = await fetchRows(origins, asked);
  return {
    ...body,
    loaded: [...asked, ...body.rows.map((row) => row.race)],
  };
}

/** The new answer replaces the rows of the races it brings. */
function mergeMatrix(prev: IMatrix | null, next: IMatrix): IMatrix {
  if (!prev) return next;
  const fresh = new Set(next.loaded);
  return {
    rows: [...prev.rows.filter((row) => !fresh.has(row.race)), ...next.rows],
    classified: next.classified,
    loaded: [...new Set([...prev.loaded, ...next.loaded])],
  };
}

export type TSpeedMode = (typeof SPEED_MODES)[number];

/** Meters as typed; `null` when it is not a valid value. */
export function parseMeters(text: string): number | null {
  const value = Number(text.trim().replace(',', '.'));
  return Number.isFinite(value) && value >= 0 && value <= 1000 ? value : null;
}

const bookOf = (
  matrix: IMatrix,
  catalog: IRaceCatalogEntry[],
  points: number
): IBuilderBook => ({
  races: new Map(catalog.map((r) => [r.slug, r])),
  rows: matrix.rows.map((row) => ({ ...row, id: '' })),
  points,
});

/**
 * The draft of the mixed race, evaluated in the browser with the same rules as
 * the server, so every choice shows at once. Each change goes to the host.
 */
export const useHybridBuilder = (
  adapter: IHybridBuilderAdapter,
  part: TBuilderPart
) => {
  const { mixed, choice, staffSpeed, fetchRows } = adapter;
  const picks = adapter.racialPicks;
  const [matrix, setMatrix] = useState<IMatrix | null>(null);
  const [catalog, setCatalog] = useState<IRaceCatalogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [order, setOrder] = useState<TSlots>([null, null]);
  const [say, setSay] = useState('');
  const [sayPart, setSayPart] = useState(part);
  const [attempt, setAttempt] = useState(0);
  // The origin just clicked, shown at once while its rows are fetched. Other
  // changes wait for it, or they would be overwritten.
  const [pendingOrigin, setPendingOrigin] = useState<IOriginPick | null>(null);
  const [originError, setOriginError] = useState<IOriginPick | null>(null);

  // What the staff typed in the speed table, kept across parts.
  const [speedTyped, setSpeedTyped] = useState<
    Partial<Record<TSpeedMode, string>>
  >({});
  const [allFailed, setAllFailed] = useState(false);

  // The message is about the part where the change was made.
  if (sayPart !== part) {
    setSayPart(part);
    setSay('');
    setOriginError(null);
  }
  const canEdit = adapter.canEdit && !pendingOrigin;

  const originsKey = (choice.parents ?? []).join(',');
  const neededKey = builderRaces(choice).join(',');
  const missing =
    !matrix ||
    (!!neededKey &&
      neededKey.split(',').some((slug) => !matrix.loaded.includes(slug)));

  useEffect(() => {
    let alive = true;
    loadRaceCatalog()
      .then((races) => {
        if (alive) setCatalog(races);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!missing) return;
    let alive = true;
    const split = (key: string) => (key ? key.split(',') : []);
    fetchMatrix(fetchRows, split(originsKey), split(neededKey))
      .then((next) => {
        if (alive) setMatrix((prev) => mergeMatrix(prev, next));
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [fetchRows, originsKey, neededKey, missing, attempt]);

  // The grants part reads any race: all the rows, once, so that a grant never
  // sends the builder back to loading.
  const allKey =
    part === 'concessoes'
      ? (catalog ?? [])
          .filter((r) => (r.choiceRules?.length ?? 0) === 0)
          .map((r) => r.slug)
          .join(',')
      : '';
  const allReady =
    !!allKey && allKey.split(',').every((s) => matrix?.loaded.includes(s));
  useEffect(() => {
    if (!allKey || allReady || allFailed) return;
    let alive = true;
    fetchMatrix(fetchRows, [], allKey.split(','))
      .then((next) => {
        if (alive) setMatrix((prev) => mergeMatrix(prev, next));
      })
      .catch(() => {
        if (alive) setAllFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [fetchRows, allKey, allReady, allFailed]);

  const slots = placeSlots(order, choice.parents ?? []);
  const points = hybridPointsOf(mixed) ?? 0;

  const book: IBuilderBook | null =
    matrix && catalog && !missing ? bookOf(matrix, catalog, points) : null;
  const result = book ? evaluateChoice(choice, book) : null;
  const notes =
    book && result
      ? builderNotes(
          result,
          book.rows,
          picks,
          staffSpeed,
          adapter.isStaff
        ).filter((n) => !adapter.inSheet || n.part !== 'atributos')
      : [];
  const done = result ? doneParts(result, notes) : null;
  if (done && Object.keys(staffSpeed ?? {}).length > 0) {
    done.concessoes = !notes.some(
      (n) => n.part === 'concessoes' && n.level === 'incomplete'
    );
  }
  const speedInvalid = SPEED_MODES.filter((mode) => {
    const text = speedTyped[mode]?.trim();
    return !!text && parseMeters(text) === null;
  });

  /** Cleans the change of what stopped being valid and writes it. */
  const write = (
    next: ICitizenRaceChoice,
    resetsPicks: boolean,
    using: IBuilderBook
  ) => {
    const clean = cleanChoice(
      next,
      using,
      adapter.isStaff ? choice : undefined
    );
    setSay(
      clean.removed.length > 0
        ? `Saiu da herança: ${clean.removed.join(', ')}. Os pontos voltaram.`
        : ''
    );
    adapter.save({
      choice: clean.choice,
      ...(resetsPicks ? { racialPicks: [] } : {}),
    });
  };

  /**
   * `resetsPicks`: origin, sub-race and strong blood decide where the attribute
   * points can go.
   */
  const commit = (next: ICitizenRaceChoice, resetsPicks = false) => {
    if (book && canEdit) write(next, resetsPicks, book);
  };

  const parentChoice = (
    slug: string,
    value: { subrace?: string; lineage?: string }
  ) => ({
    ...choice.parentChoices,
    [slug]: { ...choice.parentChoices?.[slug], ...value },
  });

  return {
    mixed,
    races: (catalog ?? []).filter((r) => (r.choiceRules?.length ?? 0) === 0),
    classified: new Set(matrix?.classified),
    staff: adapter.isStaff,
    inSheet: !!adapter.inSheet,
    openCodex: adapter.openCodex,
    book,
    result,
    notes,
    done,
    slots,
    choice,
    picks,
    staffSpeed,
    speedTyped,
    speedInvalid,
    /** An invalid value keeps the whole table from being written. */
    setSpeed: (mode: TSpeedMode, text: string) => {
      if (!canEdit) return;
      const typed = { ...speedTyped, [mode]: text };
      setSpeedTyped(typed);
      const next: ISpeedSpec = { ...staffSpeed };
      for (const key of SPEED_MODES) {
        const value = typed[key]?.trim();
        if (value === undefined) continue;
        if (!value) {
          delete next[key];
          continue;
        }
        const meters = parseMeters(value);
        if (meters === null) return;
        next[key] = meters;
      }
      adapter.saveSpeed(Object.keys(next).length > 0 ? next : null);
    },
    allRows: allReady ? 'ready' : allFailed ? 'failed' : 'loading',
    retryAllRows: () => setAllFailed(false),
    say,
    failed,
    retry: () => {
      setFailed(false);
      setAttempt((n) => n + 1);
    },
    canEdit,
    pendingOrigin,
    originError,
    setOrigin: async (index: 0 | 1, slug: string) => {
      if (slots[index] === slug || !matrix || !catalog || !canEdit) return;
      const next: TSlots = [...slots];
      next[index] = slug;
      const parents = next.filter((s): s is string => !!s);
      sheetSounds.play('pick');
      setOriginError(null);
      // The rows come first: without them the change could not be cleaned.
      let current = matrix;
      if (!current.loaded.includes(slug)) {
        // A newer race pick, here or in the codex, wins over this one.
        const stillNewest = adapter.claimRacePick();
        setPendingOrigin({ index, slug });
        try {
          current = mergeMatrix(
            current,
            await fetchMatrix(fetchRows, parents, parents)
          );
          setMatrix((prev) => mergeMatrix(prev, current));
        } catch {
          setPendingOrigin(null);
          setOriginError({ index, slug });
          return;
        }
        setPendingOrigin(null);
        if (!stillNewest()) return;
      }
      setOrder(next);
      // Not `commit`: in this render the pick still counts as pending.
      write({ ...choice, parents }, true, bookOf(current, catalog, points));
    },
    dropGrant: (ref: ICitizenRaceTraitRef) => {
      sheetSounds.play('unpick');
      commit(dropGrant(choice, ref));
    },
    setSubrace: (slug: string, subrace: string) => {
      if (choice.parentChoices?.[slug]?.subrace === subrace) return;
      sheetSounds.play('pick');
      commit(
        { ...choice, parentChoices: parentChoice(slug, { subrace }) },
        true
      );
    },
    setLineage: (slug: string, lineage: string) => {
      sheetSounds.play('pick');
      commit({ ...choice, parentChoices: parentChoice(slug, { lineage }) });
    },
    setBlood: (slug: string) => {
      if (choice.dominantParent === slug) return;
      sheetSounds.play('pick');
      commit({ ...choice, dominantParent: slug }, true);
    },
    commit,
    setPick: (index: number, key: string) => {
      if (!canEdit) return;
      const length = Math.max(picks.length, index + 1);
      const next = Array.from({ length }, (_, i) => picks[i] ?? '');
      next[index] = next[index] === key ? '' : key;
      sheetSounds.play(next[index] ? 'pick' : 'unpick');
      adapter.save({ racialPicks: next });
    },
  };
};

export type THybridBuilder = ReturnType<typeof useHybridBuilder>;
