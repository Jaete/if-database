'use client';

import type { KeyboardEvent } from 'react';
import { plural } from '@/lib/plural';
import { useCssHandles } from '@/hooks/useCssHandles';
import RaceArt from '../../RaceArt';
import RaceBadge from '../../RaceBadge';
import RaceGhostAdd from '../../RaceGhostAdd';
import RaceTags from '../../RaceTags';
import RacePanel from '../RacePanel';
import RaceDataHandles from '../handles';
import type { IRaceActions, IRaceView } from '../types';
import EvolutionsHandles from './handles';

interface IProps {
  race: IRaceView;
  /** A evolução aberta (a primeira, quando nenhuma foi escolhida). */
  current?: string;
  onSelect: (slug: string) => void;
  actions: IRaceActions;
}

/**
 * As evoluções raciais: transformações alcançadas em jogo, fora da criação.
 * Uma faixa própria depois das sub-raças, sem nenhuma condição de evolução.
 */
const Evolutions = ({ race, current: slug, onSelect, actions }: IProps) => {
  const handles = useCssHandles(EvolutionsHandles);
  const root = useCssHandles(RaceDataHandles);
  const evolutions = race.evolutions ?? [];
  const current = evolutions.find((e) => e.slug === slug) ?? evolutions[0];

  const onKey = (event: KeyboardEvent, index: number) => {
    const last = evolutions.length - 1;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (index + 1) % evolutions.length
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? (index - 1 + evolutions.length) % evolutions.length
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onSelect(evolutions[next].slug);
    document.getElementById(`race-door-${evolutions[next].slug}`)?.focus();
  };

  return (
    <section
      className={handles.raceEvo}
      id="evolucoes"
      aria-labelledby="race-h-evo"
    >
      <div className={handles.raceEvoIn}>
        <div className={root.raceSecHead}>
          <h2 id="race-h-evo">Evoluções Raciais</h2>
          <small>
            {plural(evolutions.length, 'evolução', 'evoluções')} ·
            transformações alcançadas em jogo
          </small>
        </div>
        <div className={handles.raceEvoNote}>
          <RaceBadge kind="off">Fora da criação</RaceBadge>
          <p>
            Nenhuma delas aparece na criação de personagem. As condições para
            evoluir ficam com a narração.
          </p>
        </div>
        <div
          className={handles.raceEvoDoors}
          role="tablist"
          aria-label={`Evoluções de ${race.name}`}
        >
          {evolutions.map((e, index) => {
            const on = e.slug === current?.slug;
            return (
              <button
                key={e.slug}
                id={`race-door-${e.slug}`}
                type="button"
                role="tab"
                className={handles.raceEvoDoor}
                aria-selected={on}
                aria-controls="race-evopanel"
                tabIndex={on ? 0 : -1}
                onClick={() => onSelect(e.slug)}
                onKeyDown={(ev) => onKey(ev, index)}
              >
                <RaceArt
                  image={e.image}
                  label={e.name}
                  crest={race.crest}
                  plate
                />
                {on && (
                  <span className={handles.raceEvoSel}>
                    <RaceBadge kind="own">Aberta abaixo</RaceBadge>
                  </span>
                )}
                <span className={handles.raceEvoDoorText}>
                  {e.origin && <small>Evolução de {e.origin}</small>}
                  <b>{e.name}</b>
                  {e.epithet && <em>{e.epithet}</em>}
                  <RaceTags profile={e} />
                </span>
              </button>
            );
          })}
        </div>
        {actions.canEdit && (
          <div className={handles.raceEvoAdd}>
            <RaceGhostAdd label="Evolução" onClick={actions.addEvo} />
          </div>
        )}
        {current && (
          <RacePanel race={race} sub={current} evolution actions={actions} />
        )}
      </div>
    </section>
  );
};

export default Evolutions;
