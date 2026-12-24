/** Player sheet → the engine's `IClassSheet`. The stored picks are not trusted. */

import type { IClassKit } from '../../db/classDrafts/classKit.d';
import type { ICitizenRaceChoice } from '../../db/citizens/citizen.d';
import { isTechniquePick } from './shape';
import { clampLevel } from './slots';
import type { IClassSheet, ISheetChoice, ISheetTechnique } from './types';

export interface IPlayerClassSource {
  level?: unknown;
  raceChoice?: unknown;
  archetype?: { slug?: unknown } | null;
  classPicks?: unknown;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const listOf = (value: unknown): unknown[] =>
  Array.isArray(value) ? Array.from(value) : [];

/**
 * Entries with the wrong shape are dropped. Rules are NOT judged here: run
 * `validateSheet` on the result for that. `raceSlug` comes from the race link of
 * the sheet (`raceId`), never from the free text.
 */
export function toClassSheet(
  kit: IClassKit,
  player: IPlayerClassSource,
  raceSlug?: string
): IClassSheet {
  const picks = isObject(player.classPicks) ? player.classPicks : {};
  const level = clampLevel(Number(player.level));

  const techniques = listOf(picks.techniques).flatMap(
    (t): ISheetTechnique[] => {
      if (!isTechniquePick(t)) return [];
      const { slotLevel, powerId, option, acquiredAtLevel } =
        t as ISheetTechnique;
      const acquired = Number.isInteger(acquiredAtLevel)
        ? clampLevel(acquiredAtLevel)
        : slotLevel;
      return [
        {
          slotLevel,
          powerId,
          ...(option ? { option } : {}),
          acquiredAtLevel: acquired,
        },
      ];
    }
  );
  const choices = listOf(picks.choices).flatMap((c): ISheetChoice[] =>
    isObject(c) && typeof c.setId === 'string' && typeof c.optionId === 'string'
      ? [{ setId: c.setId, optionId: c.optionId }]
      : []
  );

  const id = player.archetype?.slug;
  const chosenAt = Number(picks.archetypeChosenAtLevel);
  return {
    level,
    race: {
      ...(raceSlug ? { race: raceSlug } : {}),
      ...(isObject(player.raceChoice)
        ? { choice: player.raceChoice as ICitizenRaceChoice }
        : {}),
    },
    ...(typeof id === 'string' && id
      ? {
          archetype: {
            id,
            // A slug written by the staff has no level: the class's own.
            chosenAtLevel: Number.isInteger(chosenAt)
              ? clampLevel(chosenAt)
              : (kit.archetypeLevel ?? level),
          },
        }
      : {}),
    techniques,
    choices,
    ...(picks.retrainClosed === true ? { retrainClosed: true } : {}),
  };
}
