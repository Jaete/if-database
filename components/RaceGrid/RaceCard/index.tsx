'use client';

import Link from 'next/link';
import type { PointerEvent } from 'react';
import { abilityChips } from '@/lib/raceAbilityChips';
import { plural } from '@/lib/plural';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { PencilIcon } from '../../Icons';
import ChoiceTag from '../../ChoiceTag';
import RaceArt from '../../RaceArt';
import RaceChips from '../../RaceChips';
import RaceIconButtonHandles from '../../RaceIconButton/handles';
import type { IRaceOption } from '../useRaceGrid';
import RaceCardHandles from './handles';

interface IProps {
  race: IRaceOption;
  canEdit: boolean;
  basePath: string;
  onFocusRace: (slug: string) => void;
  /**
   * Seletor da ficha: o nome abre a página dentro da camada, em vez de navegar,
   * e o card mostra o que a ficha tem e o que está na bandeja.
   */
  choice?: {
    onOpen: () => void;
    current: boolean;
    chosen: boolean;
    takenBy?: string;
  };
}

/** O card de uma raça na listagem: a capa, o nome, os chips e as sub-raças. */
const RaceCard = ({ race, canEdit, basePath, onFocusRace, choice }: IProps) => {
  const handles = useCssHandles(RaceCardHandles);
  const iconBtn = useCssHandles(RaceIconButtonHandles);
  const cover = race.images[0];
  const count = race.subraces.length;
  const evoCount = race.evolutions?.length ?? 0;
  const parsed = abilityChips(race.abilityScoreIncrease);
  // Raça 2.0: o pacote de aptidões é da sub-raça, e o texto da raça não traz chips.
  const chips =
    parsed.length === 0 && race.managed && count > 0
      ? [
          { label: '+3', kind: 'fixed' as const },
          { label: '2 da sub-raça · 1 livre', kind: 'free' as const },
        ]
      : parsed;

  // Parallax da arte: a posição do ponteiro vira duas variáveis CSS. Com
  // movimento reduzido o SCSS anula o deslocamento.
  const track = (e: PointerEvent<HTMLLIElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty(
      '--px',
      ((e.clientX - box.left) / box.width - 0.5).toFixed(3)
    );
    e.currentTarget.style.setProperty(
      '--py',
      ((e.clientY - box.top) / box.height - 0.5).toFixed(3)
    );
  };
  const reset = (e: PointerEvent<HTMLLIElement>) => {
    e.currentTarget.style.setProperty('--px', '0');
    e.currentTarget.style.setProperty('--py', '0');
  };

  return (
    <li
      className={`${handles.racePlate}${
        cover ? '' : ` ${applyModifiers(handles.racePlate, 'noart')}`
      }`}
      onPointerEnter={() => onFocusRace(race.slug)}
      onFocus={() => onFocusRace(race.slug)}
      onPointerMove={track}
      onPointerLeave={reset}
    >
      <div className={handles.racePlateArt}>
        <RaceArt
          image={cover}
          label={race.name}
          crest={race.crest}
          alt={cover ? `Arte de ${race.name}` : undefined}
          plate={race.managed}
          note={canEdit ? 'Sem arte · adicione no editor' : 'Sem arte'}
        />
      </div>

      <div className={handles.racePlateFlags}>
        {race.unique && !choice && (
          <span className={handles.racePlatePill}>Raça única</span>
        )}
        {choice?.current && <ChoiceTag kind="current">Atual</ChoiceTag>}
        {choice?.chosen && <ChoiceTag kind="chosen">Escolhida</ChoiceTag>}
        {choice && race.unique && (
          <ChoiceTag kind={choice.takenBy ? 'blocked' : 'unique'}>
            {choice.takenBy ? `Única · ${choice.takenBy}` : 'Raça única'}
          </ChoiceTag>
        )}
      </div>

      {canEdit && (
        <Link
          href={`${basePath}/${race.slug}`}
          prefetch={false}
          className={`${iconBtn.raceIconBtn} ${applyModifiers(iconBtn.raceIconBtn, 'art')} ${handles.racePlateEdit}`}
          aria-label={`Editar ${race.name}`}
          title="Editar"
        >
          <PencilIcon />
        </Link>
      )}

      <div className={handles.racePlateBody}>
        <h2 className={handles.racePlateName}>
          {choice ? (
            <button
              type="button"
              className={handles.racePlateLink}
              onClick={choice.onOpen}
            >
              {race.name}
            </button>
          ) : (
            <Link
              href={`${basePath}/${race.slug}`}
              prefetch={false}
              className={handles.racePlateLink}
            >
              {race.name}
            </Link>
          )}
        </h2>
        <span className={handles.racePlateClasp} aria-hidden="true">
          ◆
        </span>
        <RaceChips chips={chips} />
        <p className={handles.racePlateSubs}>
          {count > 0 ? (
            <>
              <b>{plural(count, 'sub-raça', 'sub-raças')}:</b>{' '}
              {race.subraces.map((s) => s.name).join(', ')}
              {evoCount > 0 && (
                <>
                  {' · '}
                  <b>{plural(evoCount, 'evolução', 'evoluções')}</b>
                </>
              )}
            </>
          ) : (
            'Sem sub-raças'
          )}
        </p>
      </div>
    </li>
  );
};

export default RaceCard;
