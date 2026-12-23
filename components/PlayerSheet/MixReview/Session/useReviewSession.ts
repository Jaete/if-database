'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ICitizenAbility,
  ICitizenRaceChoice,
} from '@/db/citizens/citizen.d';
import type { IHybridRow } from '@/db/hybridMatrix/hybridRow.d';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import { evaluateChoice, isBloodReady } from '@/lib/hybrid/builder';
import { builderRaces } from '@/lib/hybrid/client';
import { restoreGrants, withoutGrantAbilities } from '@/lib/hybrid/grantDraft';
import { matrixKey } from '@/lib/hybrid/matrix';
import { findTrait, hybridPointsOf } from '@/lib/hybrid/rules';
import type { ISpeedSpec } from '@/lib/raceRules';
import { sheetSounds } from '@/lib/sheetSounds';
import { sameStaffSpeed } from '@/lib/staffSpeed';
import { isMixedRace, raceLabelOf } from '@/services/raceTraits.service';
import { useCatalogRequest } from '../../CatalogLayerContext';
import { loadHeritageRows } from '../../catalogs';
import type { THybridBuilder } from '../../CreationView/HybridBuilder/useHybridBuilder';
import type { IHybridBuilderAdapter } from '../../CreationView/HybridBuilder/adapter';
import { useEditing } from '../../EditingContext';
import { useMixSession } from '../../MixSessionContext';
import { mixKey } from '../../useMixSessionState';
import { sameChoice } from '../../sameChoice';
import { EMPTY_SIDE, mixSide, raceSide, reviewDiff } from '../diff';

/** The draft the review opens with: the mix of the sheet, or its race as the first origin. */
function seedOf(
  race: IRaceCatalogEntry | undefined,
  mixed: IRaceCatalogEntry,
  choice: ICitizenRaceChoice
): { choice: ICitizenRaceChoice; from?: IRaceCatalogEntry } {
  if (race?.id === mixed.id) return { choice };
  const family = choice.familyLine ? { familyLine: choice.familyLine } : {};
  if (!race || isMixedRace(race) || race.choiceRules?.length) {
    return { choice: family };
  }
  const { subrace, lineage } = choice;
  return {
    from: race,
    choice: {
      ...family,
      parents: [race.slug],
      ...(subrace || lineage
        ? { parentChoices: { [race.slug]: { subrace, lineage } } }
        : {}),
    },
  };
}

export const useReviewSession = (
  catalog: IRaceCatalogEntry[],
  mixed: IRaceCatalogEntry,
  onClose: () => void
) => {
  const { value, read, objects, setField, revertField } = useEditing();
  const layers = useCatalogRequest();
  const { saved, setHand } = useMixSession();
  const id = String(read<string>('_id') ?? '');
  const { version } = saved;
  const bySlug = new Map(catalog.map((r) => [r.slug, r]));
  const points = hybridPointsOf(mixed) ?? 0;

  // The draft left the mix the sheet is saved with, and is coming back.
  const [returning] = useState(
    () =>
      saved.raceId === mixed.id && String(value('raceId') ?? '') !== mixed.id
  );
  const [seed] = useState(() => {
    const from = seedOf(
      catalog.find((r) => r.id === String(value('raceId') ?? '')),
      mixed,
      read<ICitizenRaceChoice>('raceChoice') ?? {}
    );
    return returning
      ? { ...from, choice: restoreGrants(from.choice, saved.choice) }
      : from;
  });
  const [draft, setDraft] = useState<ICitizenRaceChoice>(seed.choice);
  const [turn, setTurn] = useState(0);
  // The stored staff speed, and what this review changes it to.
  const [savedSpeed, setSavedSpeed] = useState<ISpeedSpec>();
  const [seedSpeed] = useState(() => {
    const speed = read<ISpeedSpec>('staffSpeed');
    // Emptied by the race switch: coming back restores the saved one.
    return returning && Object.keys(speed ?? {}).length === 0
      ? undefined
      : speed;
  });
  const [speedDraft, setSpeedDraft] = useState(seedSpeed);
  const staffSpeed = speedDraft ?? savedSpeed;

  const fetchRows = useCallback(
    async (origins: string[], granted: string[]) => {
      const answer = await loadHeritageRows(id, version, origins, granted);
      setSavedSpeed(answer.staffSpeed);
      return answer;
    },
    [id, version]
  );

  // ── The stored side ──
  const savedRace = catalog.find((r) => r.id === saved.raceId);
  const savedMix =
    !!savedRace && isMixedRace(savedRace) && hybridPointsOf(savedRace) !== null;
  const savedOrigins = savedMix ? builderRaces(saved.choice).join(',') : '';
  const [attempt, setAttempt] = useState(0);
  const [stored, setStored] = useState<{
    rows: IHybridRow[] | null;
    attempt: number;
  }>();

  useEffect(() => {
    if (!savedMix) return;
    let alive = true;
    const origins = savedOrigins ? savedOrigins.split(',') : [];
    loadHeritageRows(id, version, origins, origins)
      .then(({ rows }) => {
        if (alive) {
          setStored({ rows: rows.map((r) => ({ ...r, id: '' })), attempt });
        }
      })
      .catch(() => {
        if (alive) setStored({ rows: null, attempt });
      });
    return () => {
      alive = false;
    };
  }, [id, version, savedMix, savedOrigins, attempt]);

  const storedRows = stored?.attempt === attempt ? stored.rows : undefined;
  const beforeSide = () => {
    if (!savedRace) return EMPTY_SIDE;
    if (!savedMix) {
      return raceSide(savedRace, saved.choice, bySlug, savedSpeed);
    }
    if (!storedRows) return null;
    const result = evaluateChoice(saved.choice, {
      races: bySlug,
      rows: storedRows,
      points,
    });
    return mixSide(savedRace, result, storedRows, savedSpeed);
  };

  const before = savedRace
    ? raceLabelOf(savedRace, saved.choice, bySlug)
    : saved.text
      ? `“${saved.text}”, em texto livre`
      : 'sem raça';
  const speedChanged = !sameStaffSpeed(staffSpeed, seedSpeed ?? savedSpeed);
  const changed = !sameChoice(draft, seed.choice) || speedChanged;

  // ── Leaving, and reading the codex on top ──
  const [leaving, setLeaving] = useState<'sheet' | 'codex' | null>(null);
  const [reading, setReading] = useState<{ slug: string; name: string }>();

  const go = (to: 'sheet' | 'codex') => {
    if (to === 'codex') layers.open({ kind: 'race' });
    else onClose();
  };
  const leave = (to: 'sheet' | 'codex' = 'sheet') => {
    if (changed) setLeaving(to);
    else go(to);
  };

  const picks = useRef(0);
  const adapter: IHybridBuilderAdapter = {
    mixed,
    choice: draft,
    racialPicks: [],
    staffSpeed,
    saveSpeed: (speed) => setSpeedDraft(speed ?? {}),
    canEdit: true,
    isStaff: true,
    inSheet: true,
    fetchRows,
    save: ({ choice }) => {
      if (choice) setDraft(choice);
    },
    claimRacePick: () => {
      const claim = ++picks.current;
      return () => picks.current === claim;
    },
    openCodex: (race) => {
      if (race) setReading(race);
      else leave('codex');
    },
  };

  /** What the tray and the summary show of the builder's current state. */
  const review = (builder: THybridBuilder) => {
    const { result, book } = builder;
    const old = beforeSide();
    const diff =
      old && result && book
        ? reviewDiff(old, mixSide(mixed, result, book.rows, staffSpeed))
        : null;
    return {
      diff,
      ready: !!result && isBloodReady(result),
      after: raceLabelOf(mixed, draft, bySlug),
    };
  };

  const apply = (diff: ReturnType<typeof reviewDiff>) => {
    sheetSounds.play('stampLight');
    setField('raceId', mixed.id);
    // Without the key the server would keep the stored grants.
    setField(
      'raceChoice',
      saved.choice.staffTraits?.length && !draft.staffTraits
        ? { ...draft, staffTraits: [] }
        : draft
    );
    if (sameStaffSpeed(staffSpeed, savedSpeed)) revertField('staffSpeed');
    else setField('staffSpeed', staffSpeed ?? {});
    if (returning) {
      // The restored grants are no longer written by hand.
      const abilities = objects<ICitizenAbility>('abilities');
      const names = new Map(
        saved.choice.traitOptions?.map((o) => [matrixKey(o.ref), o.option])
      );
      const rest = withoutGrantAbilities(
        abilities,
        (saved.choice.staffTraits ?? []).map((ref) => ({
          name: ref.name,
          option: names.get(matrixKey(ref)),
          description: findTrait(bySlug, ref)?.description,
        }))
      );
      if (rest.length !== abilities.length) setField('abilities', rest);
    }
    setHand(
      diff.hand.length > 0
        ? {
            key: mixKey(mixed.id, draft),
            items: diff.hand,
            done: diff.hand.map(() => false),
          }
        : null
    );
    onClose();
  };

  return {
    adapter,
    draft,
    seed,
    speedChanged,
    turn,
    undo: () => {
      sheetSounds.play('crumple');
      setDraft(seed.choice);
      setSpeedDraft(seedSpeed);
      setTurn((n) => n + 1);
    },
    before,
    changed,
    review,
    apply,
    failed: savedMix && storedRows === null,
    retry: () => setAttempt((n) => n + 1),
    leaving,
    leave,
    stay: () => setLeaving(null),
    discard: () => go(leaving ?? 'sheet'),
    reading,
    stopReading: () => setReading(undefined),
  };
};
