'use client';

import { useId } from 'react';
import type { IRaceChoice } from '@/lib/catalogChoice';
import { MIXED_PAUSED_MESSAGE } from '@/lib/hybrid/client';
import { hybridPointsOf } from '@/lib/hybrid/rules';
import { subraceRule } from '@/lib/raceRules';
import { isMixedRace } from '@/services/raceTraits.service';
import { sanitizeRaceChoice } from '@/services/raceLineage';
import { useCssHandles } from '@/hooks/useCssHandles';
import ChoiceTag from '../../ChoiceTag';
import RacePicks from '../../RacePicks';
import type { IRaceView } from '../types';
import ChoiceStripHandles from './handles';
import '@/styles/components/raceChoiceStrip.scss';

interface IProps {
  race: IRaceView;
  choice: IRaceChoice;
  /** Sub-raça em foco na página, para a faixa acompanhar o que se lê. */
  focusedSub?: string;
  onFocusSub: (slug: string) => void;
}

/**
 * A faixa de escolha no topo da página da raça (modo escolha): usar esta raça,
 * a sub-raça, a linhagem e as opções das habilidades.
 */
const ChoiceStrip = ({ race, choice, focusedSub, onFocusSub }: IProps) => {
  const handles = useCssHandles(ChoiceStripHandles);
  const pausedId = useId();
  const entry = choice.catalog.find((r) => r.slug === race.slug);
  const bySlug = new Map(choice.catalog.map((r) => [r.slug, r]));
  const mixed = isMixedRace(race);
  const required = subraceRule(race).mode === 'required';
  const taken = entry?.takenBy;
  const isCurrent = choice.current?.slug === race.slug;
  // Without a point budget only the staff picks Mestiço.
  const paused =
    mixed &&
    !isCurrent &&
    !choice.staff &&
    !!entry &&
    hybridPointsOf(entry) === null;
  const draft = choice.draft;
  const using = draft?.slug === race.slug;
  const warnSub = race.subraces.find(
    (s) =>
      s.availability?.sex &&
      (using ? draft?.choice.subrace === s.slug : focusedSub === s.slug)
  );

  // A race opened from the mixed builder ("ver raça").
  if (choice.mode === 'origin') {
    return (
      <div className={handles.raceStrip}>
        <div className={handles.raceStripHead}>
          <h2 className={handles.raceStripTitle}>{race.name}</h2>
          <p className={handles.raceStripNote}>
            Só leitura. Volte para continuar a montagem do Mestiço.
          </p>
        </div>
      </div>
    );
  }

  const pickWhole = () =>
    choice.onChange({
      slug: race.slug,
      choice: using ? draft.choice : isCurrent ? choice.current!.choice : {},
    });

  const pickSub = (slug: string | undefined) => {
    if (slug) onFocusSub(slug);
    if (!entry) return;
    choice.onChange({
      slug: race.slug,
      choice: sanitizeRaceChoice(
        entry,
        { ...(using ? draft.choice : {}), subrace: slug },
        bySlug
      ),
    });
  };

  return (
    <div className={handles.raceStrip}>
      <div className={handles.raceStripHead}>
        <h2 className={handles.raceStripTitle}>
          {mixed ? 'Mestiço' : race.name}
        </h2>
        {isCurrent && <ChoiceTag kind="current">Atual</ChoiceTag>}
        {using && !isCurrent && <ChoiceTag kind="chosen">Escolhida</ChoiceTag>}
        {race.unique && (
          <ChoiceTag kind={taken ? 'blocked' : 'unique'}>
            {taken ? `Raça única · ${taken.name}` : 'Raça única'}
          </ChoiceTag>
        )}
      </div>
      {taken && (
        <p className={handles.raceStripNote}>
          {race.name} é uma raça única e já pertence a {taken.name}. Não dá para
          escolher.
        </p>
      )}
      {!taken && !mixed && race.subraces.length > 0 && (
        <div
          className={handles.raceStripSubs}
          role="radiogroup"
          aria-label="Sub-raça"
        >
          {!required && (
            <button
              type="button"
              role="radio"
              aria-checked={using && !draft.choice.subrace}
              className={handles.raceStripSub}
              onClick={() => pickSub(undefined)}
            >
              Sem sub-raça
            </button>
          )}
          {race.subraces.map((s) => (
            <button
              key={s.slug}
              type="button"
              role="radio"
              aria-checked={using && draft.choice.subrace === s.slug}
              aria-current={focusedSub === s.slug || undefined}
              className={handles.raceStripSub}
              onClick={() => pickSub(s.slug)}
            >
              {s.name}
              {s.availability?.sex && (
                <small>
                  {' '}
                  só {s.availability.sex === 'M' ? 'masc.' : 'fem.'}
                </small>
              )}
            </button>
          ))}
        </div>
      )}
      {!taken && warnSub?.availability && (
        <p className={handles.raceStripWarn} role="note">
          {warnSub.name}: só personagens{' '}
          {warnSub.availability.sex === 'M' ? 'masculinos' : 'femininas'} em
          criações novas. É um aviso; a escolha não é bloqueada.
        </p>
      )}
      {!taken && using && entry && (
        <RacePicks
          race={entry}
          choice={draft.choice}
          onChange={(next) =>
            choice.onChange({ slug: race.slug, choice: next })
          }
        />
      )}
      {!taken && (
        <div className={handles.raceStripActs}>
          <button
            type="button"
            className={handles.raceStripBtn}
            disabled={
              paused || (using && (mixed || race.subraces.length === 0))
            }
            aria-describedby={paused ? pausedId : undefined}
            onClick={pickWhole}
          >
            {using
              ? 'Raça escolhida'
              : mixed
                ? 'Usar Mestiço e montar a mistura'
                : `Usar ${race.name}`}
          </button>
        </div>
      )}
      {!taken && paused && (
        <p id={pausedId} className={handles.raceStripWarn} role="note">
          {MIXED_PAUSED_MESSAGE}
        </p>
      )}
    </div>
  );
};

export default ChoiceStrip;
