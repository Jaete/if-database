'use client';

import { useEffect, useRef, useState } from 'react';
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
import { builderRaces, type TClientHybridRow } from '@/lib/hybrid/client';
import { hybridPointsOf } from '@/lib/hybrid/rules';
import { sheetSounds } from '@/lib/sheetSounds';
import { loadRaceCatalog } from '../../catalogs';
import { useStep } from '../useStep';

type TSlots = [string | null, string | null];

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

interface IMatrix {
  rows: TClientHybridRow[];
  classified: string[];
  /** Races whose rows were already asked for. */
  loaded: string[];
}

async function fetchMatrix(
  id: string,
  origins: string[],
  asked: string[]
): Promise<IMatrix> {
  const res = await fetch(
    `/api/embed/players/${id}/draft/hybrid?origins=${origins.map(encodeURIComponent).join(',')}`
  );
  if (!res.ok) throw new Error();
  const body = (await res.json()) as Omit<IMatrix, 'loaded'>;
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
 * the server, so every choice shows at once. Each change goes to the draft.
 */
export const useHybridBuilder = (part: TBuilderPart) => {
  const { creation, data, player, d } = useStep();
  const id = String(player._id);
  const [matrix, setMatrix] = useState<IMatrix | null>(null);
  const [catalog, setCatalog] = useState<IRaceCatalogEntry[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [order, setOrder] = useState<TSlots>([null, null]);
  const [say, setSay] = useState('');
  const [sayPart, setSayPart] = useState(part);
  // While a new origin loads, other changes would be overwritten.
  const loading = useRef(false);

  // The message is about the part where the change was made.
  if (sayPart !== part) {
    setSayPart(part);
    setSay('');
  }

  const mixed = d.race!;
  const choice = (player.raceChoice ?? {}) as ICitizenRaceChoice;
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
  }, []);

  useEffect(() => {
    if (!missing) return;
    let alive = true;
    const split = (key: string) => (key ? key.split(',') : []);
    fetchMatrix(id, split(originsKey), split(neededKey))
      .then((next) => {
        if (alive) setMatrix((prev) => mergeMatrix(prev, next));
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [id, originsKey, neededKey, missing]);

  const picks = data.creation.racialPicks ?? [];
  const staffSpeed = data.creation.staffSpeed;
  const slots = placeSlots(order, choice.parents ?? []);
  const points = hybridPointsOf(mixed) ?? 0;

  const book: IBuilderBook | null =
    matrix && catalog && !missing ? bookOf(matrix, catalog, points) : null;
  const result = book ? evaluateChoice(choice, book) : null;
  const notes =
    book && result ? builderNotes(result, book.rows, picks, staffSpeed) : [];
  const done = result ? doneParts(result, notes) : null;

  /**
   * Writes a change, dropping what stopped being valid. `resetsPicks`: origin,
   * sub-race and strong blood decide where the attribute points can go.
   */
  const commit = (
    next: ICitizenRaceChoice,
    resetsPicks = false,
    using = book
  ) => {
    if (!using || !creation.canEdit || loading.current) return;
    const clean = cleanChoice(
      next,
      using,
      creation.isStaff ? choice : undefined
    );
    setSay(
      clean.removed.length > 0
        ? `Saiu da herança: ${clean.removed.join(', ')}. Os pontos voltaram.`
        : ''
    );
    creation.patch({
      fields: { raceChoice: clean.choice },
      ...(resetsPicks ? { creation: { racialPicks: [] } } : {}),
    });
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
    staff: creation.isStaff,
    book,
    result,
    notes,
    done,
    slots,
    choice,
    picks,
    staffSpeed,
    say,
    failed,
    canEdit: creation.canEdit,
    setOrigin: async (index: 0 | 1, slug: string) => {
      if (slots[index] === slug || !matrix || !catalog) return;
      if (!creation.canEdit || loading.current) return;
      const next: TSlots = [...slots];
      next[index] = slug;
      const parents = next.filter((s): s is string => !!s);
      sheetSounds.play('pick');
      // The rows come first: without them the change could not be cleaned.
      let current = matrix;
      if (!current.loaded.includes(slug)) {
        loading.current = true;
        setSay('Carregando a origem…');
        try {
          current = mergeMatrix(
            current,
            await fetchMatrix(id, parents, parents)
          );
          setMatrix((prev) => mergeMatrix(prev, current));
          loading.current = false;
        } catch {
          loading.current = false;
          setSay('Não foi possível carregar essa origem. Tente de novo.');
          return;
        }
      }
      setOrder(next);
      commit({ ...choice, parents }, true, bookOf(current, catalog, points));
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
      if (!creation.canEdit || loading.current) return;
      const length = Math.max(picks.length, index + 1);
      const next = Array.from({ length }, (_, i) => picks[i] ?? '');
      next[index] = next[index] === key ? '' : key;
      sheetSounds.play(next[index] ? 'pick' : 'unpick');
      creation.patch({ creation: { racialPicks: next } });
    },
  };
};

export type THybridBuilder = ReturnType<typeof useHybridBuilder>;
