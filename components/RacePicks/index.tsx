'use client';

import type {
  ICitizenRaceChoice,
  ICitizenRaceTraitRef,
} from '@/db/citizens/citizen.d';
import type { IRaceCatalogEntry } from '@/db/races/race.d';
import { useCssHandles } from '@/hooks/useCssHandles';
import { isCreationChoiceTrait } from '@/lib/raceView';
import { sheetSounds } from '@/lib/sheetSounds';
import {
  isMixedRace,
  resolveRaceTraits,
  traitMatchesRef,
} from '@/services/raceTraits.service';
import RacePicksHandles from './handles';
import '@/styles/components/racePicks.scss';

interface IProps {
  race: IRaceCatalogEntry;
  choice: ICitizenRaceChoice;
  disabled?: boolean;
  onChange: (choice: ICitizenRaceChoice) => void;
}

interface IGroup {
  key: string;
  title: string;
  text?: string;
  picked?: string;
  options: { value: string; name: string; note?: string }[];
  pick: (value: string) => void;
}

/**
 * What a common race asks to choose at creation: the lineage and one option of
 * each trait that has them. The point-based Mestiço has its own builder.
 */
const RacePicks = ({ race, choice, disabled, onChange }: IProps) => {
  const handles = useCssHandles(RacePicksHandles);
  if (isMixedRace(race)) return null;

  const groups: IGroup[] = [];
  if (race.lineages?.length) {
    groups.push({
      key: 'lineage',
      title: 'Linhagem dracônica',
      picked: race.lineages.find((l) => l.slug === choice.lineage)?.slug,
      options: race.lineages.map((l) => ({
        value: l.slug,
        name: l.name,
        note: l.element,
      })),
      pick: (lineage) => onChange({ ...choice, lineage }),
    });
  }
  for (const trait of resolveRaceTraits(race, choice)) {
    if (!isCreationChoiceTrait(trait)) continue;
    const ref: ICitizenRaceTraitRef = trait.ref;
    groups.push({
      key: `${ref.subrace ?? ''}:${ref.name}`,
      title: trait.name,
      text: trait.description,
      picked: trait.chosen?.name,
      options: (trait.options ?? []).map((o) => ({
        value: o.name,
        name: o.name,
        note: o.description,
      })),
      pick: (option) =>
        onChange({
          ...choice,
          traitOptions: [
            ...(choice.traitOptions ?? []).filter(
              (o) => !traitMatchesRef(trait, o.ref)
            ),
            { ref, option },
          ],
        }),
    });
  }
  if (groups.length === 0) return null;

  return (
    <div className={handles.racePicks}>
      {groups.map((group) => (
        <div key={group.key} className={handles.racePicksGroup}>
          <div className={handles.racePicksLabel}>
            <span>{group.title}</span>
            {!group.picked && (
              <span className={handles.racePicksMissing}>Falta escolher</span>
            )}
          </div>
          {group.text && <p className={handles.racePicksText}>{group.text}</p>}
          <div
            className={handles.racePicksOptions}
            role="radiogroup"
            aria-label={group.title}
          >
            {group.options.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                className={handles.racePicksOption}
                aria-checked={group.picked === option.value}
                disabled={disabled}
                onClick={() => {
                  sheetSounds.play('pick');
                  group.pick(option.value);
                }}
              >
                <b className={handles.racePicksName}>{option.name}</b>
                {option.note && (
                  <small className={handles.racePicksNote}>{option.note}</small>
                )}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export default RacePicks;
