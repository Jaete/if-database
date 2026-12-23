'use client';

import { useCallback, useEffect, useState } from 'react';
import type {
  ICitizenAbility,
  ICitizenRaceChoice,
  IPlayerLineage,
} from '@/db/citizens/citizen.d';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import { evaluateChoice } from '@/lib/hybrid/builder';
import { builderRaces } from '@/lib/hybrid/client';
import { heritageView } from '@/lib/hybrid/heritage';
import { originEntries } from '@/lib/hybrid/origins';
import { hybridPointsOf } from '@/lib/hybrid/rules';
import type { ISpeedSpec } from '@/lib/raceRules';
import { buildLineage, raceAbility } from '@/services/raceLineage';
import {
  hybridResolvedTraits,
  isMixedRace,
} from '@/services/raceTraits.service';
import { loadHeritageRows, loadRaceCatalog, type ISheetRows } from './catalogs';
import { useEditing } from './EditingContext';
import { useHeritage } from './HeritageContext';
import type { IHeritageState } from './useHeritageState';

/** What is left to fix by hand after a review. A reminder, never stored. */
export interface IHandReminder {
  /** `mixKey` of the applied draft: discarding it drops the reminder. */
  key: string;
  items: { label: string; text: string }[];
  done: boolean[];
}

export interface IMixSession {
  /** What is stored, under the draft. */
  saved: {
    raceId: string;
    choice: ICitizenRaceChoice;
    /** The free-text race of a sheet without a link. */
    text: string;
    version: string;
    status?: IPublicPlayer['status'];
  };
  preview: { lineage: IPlayerLineage; abilities: ICitizenAbility[] } | null;
  hand: IHandReminder | null;
  setHand: (hand: IHandReminder | null) => void;
}

/** What of a mix survives the server's cleaning of the choice. */
export const mixKey = (raceId: string, choice: ICitizenRaceChoice) =>
  JSON.stringify([
    raceId,
    choice.dominantParent ?? '',
    originEntries(choice).map((o) => `${o.key}:${o.subrace ?? ''}`),
    (choice.hybridTraits ?? []).map((r) => r.name),
    (choice.traitOptions ?? []).map((o) => o.option),
    (choice.staffTraits ?? []).map((r) => r.name),
  ]);

export const useMixSessionState = (player: IPublicPlayer) => {
  const { editable, value, read, isFieldDirty } = useEditing();
  const parent = useHeritage();
  const id = String(player._id);
  const version = String(player.updatedAt);
  const raceId = String(value('raceId') ?? '');
  const choice = read<ICitizenRaceChoice>('raceChoice') ?? {};
  const speedDraft = isFieldDirty('staffSpeed')
    ? read<ISpeedSpec>('staffSpeed')
    : undefined;
  const dirty =
    editable &&
    (isFieldDirty('raceId') || isFieldDirty('raceChoice') || !!speedDraft);
  const origins = builderRaces(choice).join(',');
  const parents = (choice.parents ?? []).join(',');

  const [hand, setHand] = useState<IHandReminder | null>(null);
  const [attempt, setAttempt] = useState(0);
  const key = `${id}:${version}:${parents}:${origins}:${attempt}`;
  const [answer, setAnswer] = useState<{
    key: string;
    /** `off`: the draft is not a point-based mix. */
    data: { catalog: IRaceCatalogEntry[]; rows: ISheetRows } | null | 'off';
  } | null>(null);

  useEffect(() => {
    if (!dirty) return;
    let alive = true;
    loadRaceCatalog()
      .then(async (catalog) => {
        const race = catalog.find((r) => r.id === raceId);
        if (!race || !isMixedRace(race) || hybridPointsOf(race) === null) {
          if (alive) setAnswer({ key, data: 'off' });
          return;
        }
        const split = (list: string) => (list ? list.split(',') : []);
        const rows = await loadHeritageRows(
          id,
          version,
          split(parents),
          split(origins)
        );
        if (alive) setAnswer({ key, data: { catalog, rows } });
      })
      .catch(() => {
        if (alive) setAnswer({ key, data: null });
      });
    return () => {
      alive = false;
    };
  }, [dirty, id, version, raceId, parents, origins, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const current = dirty && answer?.key === key ? answer : null;
  const data = current?.data === 'off' ? null : current?.data;
  const race = data?.catalog.find((r) => r.id === raceId);
  const points = race && isMixedRace(race) ? hybridPointsOf(race) : null;

  let preview: IMixSession['preview'] = null;
  let heritage: IHeritageState = parent;
  if (data && race && points !== null) {
    const { rows } = data.rows;
    const staffSpeed = speedDraft ?? data.rows.staffSpeed;
    const bySlug = new Map(data.catalog.map((r) => [r.slug, r]));
    const full = rows.map((row) => ({ ...row, id: '' }));
    const result = evaluateChoice(choice, {
      races: bySlug,
      rows: full,
      points,
    });
    const traits = hybridResolvedTraits(result, bySlug);
    preview = {
      lineage: buildLineage(race, choice, bySlug, traits, {
        result,
        rows: full,
        staffSpeed,
      }),
      abilities: traits.map((trait) => raceAbility(trait)),
    };
    heritage = {
      status: 'ready',
      heritage: heritageView(result, full, staffSpeed, {
        rows: full,
        classified: data.rows.classified,
      }),
      retry,
    };
  } else if (dirty && current?.data !== 'off') {
    // Only a point-based mix waits; other drafts keep what was read.
    if (current && !current.data) {
      heritage = { status: 'failed', heritage: null, retry };
    } else if (!current && origins) {
      heritage = { status: 'loading', heritage: null, retry };
    }
  }

  const session: IMixSession = {
    saved: {
      raceId: String(player.raceId ?? ''),
      choice: (player.raceChoice ?? {}) as ICitizenRaceChoice,
      text: String(player.race ?? ''),
      version,
      status: player.status,
    },
    preview,
    hand: hand && hand.key === mixKey(raceId, choice) ? hand : null,
    setHand,
  };
  return { session, heritage };
};
