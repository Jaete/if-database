'use client';

import { useState, type KeyboardEvent } from 'react';
import type { IRaceCrossEvolution } from '@/lib/raceCrossEvolutions';
import { useCssHandles } from '@/hooks/useCssHandles';
import RaceArt from '../../RaceArt';
import RaceBadge from '../../RaceBadge';
import RaceGhostAdd from '../../RaceGhostAdd';
import RaceTags from '../../RaceTags';
import RacePanel from '../RacePanel';
import CrossDoor from './CrossDoor';
import CrossPanel from './CrossPanel';
import RaceDataHandles from '../handles';
import type { IRaceActions, IRaceView } from '../types';
import EvolutionsHandles from './handles';

interface IProps {
  race: IRaceView;
  /** A evolução aberta (a primeira, quando nenhuma foi escolhida). */
  current?: string;
  onSelect: (slug: string) => void;
  actions: IRaceActions;
  /** As que qualquer raça recebe (já filtradas para esta). */
  cross: IRaceCrossEvolution[];
  initialCross?: string;
}

/**
 * As evoluções raciais, numa faixa própria depois das sub-raças: as exclusivas
 * da raça (alcançadas em jogo, sem condição escrita) e as transversais, que
 * dizem como se chega a elas.
 */
const Evolutions = ({
  race,
  current: slug,
  onSelect,
  actions,
  cross,
  initialCross,
}: IProps) => {
  const handles = useCssHandles(EvolutionsHandles);
  const root = useCssHandles(RaceDataHandles);
  const evolutions = race.evolutions ?? [];
  const current = evolutions.find((e) => e.slug === slug) ?? evolutions[0];
  // Only one panel is open at a time. With none of its own, a race opens on
  // the first transversal one.
  const [picked, setPicked] = useState<string | null | undefined>(initialCross);
  const open = cross.find(
    (e) =>
      e.slug ===
      (picked === undefined && evolutions.length === 0
        ? cross[0]?.slug
        : picked)
  );
  const select = (next: string) => {
    setPicked(null);
    onSelect(next);
  };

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
    select(evolutions[next].slug);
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
            {[
              evolutions.length > 0 && `${evolutions.length} de ${race.name}`,
              cross.length > 0 && `${cross.length} de qualquer raça`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </small>
        </div>
        {(evolutions.length > 0 || actions.canEdit) && (
          <div className={handles.raceEvoGroup}>
            <h3>Exclusivas de {race.name}</h3>
            <div className={handles.raceEvoNote}>
              <RaceBadge kind="off">Fora da criação</RaceBadge>
              <p>
                Alcançadas em jogo. As condições para evoluir ficam com a
                narração.
              </p>
            </div>
            <div
              className={handles.raceEvoDoors}
              role="tablist"
              aria-label={`Evoluções de ${race.name}`}
            >
              {evolutions.map((e, index) => {
                const focusable = e.slug === current?.slug;
                const on = focusable && !open;
                return (
                  <button
                    key={e.slug}
                    id={`race-door-${e.slug}`}
                    type="button"
                    role="tab"
                    className={handles.raceEvoDoor}
                    aria-selected={on}
                    aria-controls="race-evopanel"
                    tabIndex={focusable ? 0 : -1}
                    onClick={() => select(e.slug)}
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
            {current && !open && (
              <RacePanel
                race={race}
                sub={current}
                evolution
                actions={actions}
              />
            )}
          </div>
        )}
        {cross.length > 0 && (
          <div className={handles.raceEvoGroup}>
            <h3>Transversais, de qualquer raça</h3>
            <p className={handles.raceEvoGroupNote}>
              Podem surgir em povos diferentes. Quem recebe continua com a raça
              e a sub-raça de origem.
            </p>
            {cross.map((e) => (
              <CrossDoor
                key={e.slug}
                evolution={e}
                open={open?.slug === e.slug}
                onToggle={() =>
                  setPicked(open?.slug === e.slug ? null : e.slug)
                }
              />
            ))}
            {open && (
              <CrossPanel
                evolution={open}
                raceName={race.name}
                actions={actions}
              />
            )}
          </div>
        )}
      </div>
    </section>
  );
};

export default Evolutions;
