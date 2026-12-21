'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { speedLabels } from '@/lib/raceView';
import RaceBadge from '../../RaceBadge';
import RaceTable from '../../RaceTable';
import RaceTableHandles from '../../RaceTable/handles';
import type { IRaceView } from '../types';
import BoardHandles from './handles';

interface IProps {
  race: IRaceView;
  currentSub?: string;
  onSelectSub: (slug: string) => void;
}

/**
 * O quadro das sub-raças: altura, longevidade, deslocamento e quem pode
 * escolher cada uma. Terra e Ar são colunas no computador e um campo só
 * ("Deslocamento") no celular.
 */
const Board = ({ race, currentSub, onSelectSub }: IProps) => {
  const handles = useCssHandles(BoardHandles);
  const link = useCssHandles(RaceTableHandles);
  const base = speedLabels(race.speed);

  return (
    <RaceTable
      label="Quadro das sub-raças"
      head={[
        'Sub-raça',
        'Altura',
        'Longevidade',
        'Terra',
        'Ar',
        'Deslocamento',
        'Na criação',
      ]}
      only={[
        undefined,
        undefined,
        undefined,
        'desktop',
        'desktop',
        'phone',
        undefined,
      ]}
      num={[3, 4]}
      widths={[
        '22%',
        undefined,
        undefined,
        '4.5rem',
        '4.5rem',
        undefined,
        undefined,
      ]}
      rows={race.subraces.map((s) => {
        const own = s.speed ? speedLabels(s.speed) : base;
        // Sub-raça com deslocamento próprio e sem voo: não voa.
        const air = s.speed ? own.air : base.air;
        const land = own.land ?? base.land;
        return {
          key: s.slug,
          current: s.slug === currentSub,
          cells: [
            <button
              key="n"
              type="button"
              className={link.raceTableLink}
              onClick={() => onSelectSub(s.slug)}
            >
              {s.name}
            </button>,
            s.height ?? race.height ?? '—',
            s.longevity ?? race.longevity ?? '—',
            land ?? '—',
            air ?? '—',
            <span key="m" className={handles.raceBoardMove}>
              {land && (
                <span>
                  <em>Terra</em>
                  <b>{land}</b>
                </span>
              )}
              {air && (
                <span>
                  <em>Ar</em>
                  <b>{air}</b>
                </span>
              )}
            </span>,
            s.availability?.sex ? (
              <RaceBadge key="a" kind="none">
                Só {s.availability.sex === 'M' ? 'masculinos' : 'femininas'}
              </RaceBadge>
            ) : (
              'Ambos os sexos'
            ),
          ],
        };
      })}
    />
  );
};

export default Board;
