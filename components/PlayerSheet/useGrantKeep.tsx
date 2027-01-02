'use client';

import { useState } from 'react';
import type {
  ICitizenAbility,
  ICitizenRaceChoice,
} from '@/db/citizens/citizen.d';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import { keptGrantAbilities } from '@/lib/hybrid/grantDraft';
import { matrixKey } from '@/lib/hybrid/matrix';
import { findTrait, hybridPointsOf } from '@/lib/hybrid/rules';
import type { ISpeedSpec } from '@/lib/raceRules';
import { isMixedRace, resolveRaceTraits } from '@/services/raceTraits.service';
import { useCreation } from './CreationContext';
import { sourceText, speedText } from './CreationView/HybridBuilder/format';
import { useEditing } from './EditingContext';
import GrantKeep, { type IKeepItem } from './GrantKeep';
import { useHeritage } from './HeritageContext';

const SPEED_KEY = 'speed';

interface IArgs {
  /** The race of the draft, and the one picked in the codex. */
  current?: IRaceCatalogEntry;
  next?: IRaceCatalogEntry;
  nextChoice?: ICitizenRaceChoice;
  bySlug: Map<string, IRaceCatalogEntry>;
  staff: boolean;
  inCreation: boolean;
}

/**
 * A race switch away from a point-based Mestiço: the staff marks which grants
 * and set speed stay; a player is warned that the grants go.
 */
export const useGrantKeep = ({
  current,
  next,
  nextChoice,
  bySlug,
  staff,
  inCreation,
}: IArgs) => {
  const { read, objects, setField } = useEditing();
  const { heritage, status, retry } = useHeritage();
  const creation = useCreation();
  const [dropped, setDropped] = useState<ReadonlySet<string>>(new Set());

  const leaving =
    !!current &&
    !!next &&
    current.id !== next.id &&
    isMixedRace(current) &&
    hybridPointsOf(current) !== null;

  const choice = read<ICitizenRaceChoice>('raceChoice') ?? {};
  const grants = leaving ? (choice.staffTraits ?? []) : [];
  const described = grants.map((ref) => {
    const trait = findTrait(bySlug, ref);
    const option = choice.traitOptions?.find(
      (o) => matrixKey(o.ref) === matrixKey(ref)
    )?.option;
    return { ref, trait, option };
  });
  const names = described.map((g) => g.ref.name);

  // Only the staff is ever told the set speed.
  const draftSpeed = read<ISpeedSpec>('staffSpeed');
  const speed =
    leaving && staff
      ? inCreation
        ? creation.data?.creation.staffSpeed
        : (draftSpeed ?? heritage?.staffSpeed ?? undefined)
      : undefined;
  const hasSpeed = Object.keys(speed ?? {}).length > 0;
  const wait =
    leaving &&
    staff &&
    !inCreation &&
    !draftSpeed &&
    (status === 'loading' || status === 'failed')
      ? status
      : undefined;

  const given = new Set(
    leaving ? resolveRaceTraits(next, nextChoice).map((t) => t.name) : []
  );
  const items: IKeepItem[] = [
    ...(inCreation ? [] : described).map(({ ref, option }) => ({
      key: matrixKey(ref),
      name: ref.name,
      detail: [
        sourceText(bySlug.get(ref.race), ref),
        option && `opção ${option}`,
      ]
        .filter(Boolean)
        .join(', '),
      duplicate: given.has(ref.name),
    })),
    ...(hasSpeed
      ? [
          {
            key: SPEED_KEY,
            name: 'Deslocamento definido',
            detail: speedText(speed!) || 'modos retirados',
          },
        ]
      : []),
  ];

  const lost = !staff || inCreation ? names : [];
  const shown = staff
    ? items.length > 0 || lost.length > 0 || !!wait
    : lost.length > 0;

  const removed = [
    ...lost,
    ...items.filter((i) => dropped.has(i.key)).map((i) => i.name),
  ];

  return {
    /** Grants (and set speed) that applying takes off the sheet. */
    removed,
    /** The staff changed what stays. */
    touched: shown && dropped.size > 0,
    controls: shown ? (
      <GrantKeep
        staff={staff}
        items={items}
        dropped={dropped}
        onToggle={(key) =>
          setDropped((prev) => {
            const out = new Set(prev);
            if (!out.delete(key)) out.add(key);
            return out;
          })
        }
        lost={lost}
        carried={!inCreation && described.length > 0}
        wait={wait}
        onRetry={retry}
      />
    ) : undefined,
    /** The player gives the grants up by applying. */
    losing: !staff && lost.length > 0,
    waiting: !!wait,
    reset: () => setDropped(new Set()),
    /** Called along with the new race going into the draft. */
    apply: () => {
      if (!leaving || !staff) return;
      if (hasSpeed && dropped.has(SPEED_KEY)) setField('staffSpeed', {});
      if (inCreation) return;
      const abilities = objects<ICitizenAbility>('abilities');
      const added = keptGrantAbilities(
        abilities,
        described
          .filter(
            ({ ref }) => !dropped.has(matrixKey(ref)) && !given.has(ref.name)
          )
          .map(({ ref, trait, option }) => ({
            name: ref.name,
            option,
            description: trait?.description,
          }))
      );
      if (added.length > 0) setField('abilities', [...abilities, ...added]);
    },
  };
};
