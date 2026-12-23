'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import type { IRaceCrossEvolution } from '@/lib/raceCrossEvolutions';
import RaceBadge from '../../../RaceBadge';
import RaceTags from '../../../RaceTags';
import CrossDoorHandles from './handles';

interface IProps {
  evolution: IRaceCrossEvolution;
  open: boolean;
  onToggle: () => void;
}

/** The entry of an evolution any race can receive. */
const CrossDoor = ({ evolution, open, onToggle }: IProps) => {
  const handles = useCssHandles(CrossDoorHandles);

  return (
    <button
      type="button"
      className={handles.raceEvoCross}
      aria-expanded={open}
      onClick={onToggle}
    >
      {evolution.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={evolution.image}
          alt={`Capa: ${evolution.plural ?? evolution.name}`}
        />
      )}
      <span className={handles.raceEvoCrossText}>
        <small>Evolução de qualquer raça</small>
        <b>{evolution.name}</b>
        {evolution.epithet && <em>{evolution.epithet}</em>}
        <RaceTags
          profile={{
            access: 'restrito',
            availability: { sex: evolution.sex },
          }}
        />
        {evolution.requirement && (
          <>
            <RaceBadge kind="own">Na criação, por sorteio</RaceBadge>
            <span className={handles.raceEvoCrossCond}>
              {evolution.requirement}
            </span>
          </>
        )}
        <span className={handles.raceEvoCrossOpen}>
          {open ? 'Aberta abaixo' : 'Ler a evolução'}
        </span>
      </span>
    </button>
  );
};

export default CrossDoor;
