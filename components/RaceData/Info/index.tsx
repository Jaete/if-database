'use client';

import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { speedLabels, visibleFacts } from '@/lib/raceView';
import { PencilIcon } from '../../Icons';
import RaceIconButton from '../../RaceIconButton';
import RaceTags from '../../RaceTags';
import SheetHandles from '../Sheet/handles';
import type { IRaceView } from '../types';
import InfoHandles from './handles';

interface IProps {
  race: IRaceView;
  canEdit: boolean;
  onEdit: () => void;
}

/** "Informações gerais" de uma raça 2.0: etiquetas, campos tipados e fatos. */
const Info = ({ race, canEdit, onEdit }: IProps) => {
  const handles = useCssHandles(InfoHandles);
  const sheet = useCssHandles(SheetHandles);
  const move = speedLabels(race.speed);
  const moves = [
    ['Terra', move.land],
    ['Ar', move.air],
    ['Água', move.swim],
  ].filter(([, v]) => v) as [string, string][];
  const facts = visibleFacts(race.facts, ['Altura', 'Tamanho', 'Deslocamento']);
  const hasSubs = race.subraces.length > 0;
  const packaged = hasSubs && race.abilityBonusOverride?.trim() === 'NENHUM';

  const typed: {
    key: string;
    label: string;
    value: ReactNode;
    wide?: boolean;
    muted?: boolean;
  }[] = [];
  if (race.size)
    typed.push({ key: 'size', label: 'Tamanho', value: race.size });
  if (race.height)
    typed.push({ key: 'height', label: 'Altura', value: race.height });
  else if (hasSubs)
    typed.push({
      key: 'height',
      label: 'Altura',
      value: 'Conforme a sub-raça',
      muted: true,
    });
  if (race.maturity)
    typed.push({ key: 'maturity', label: 'Maturidade', value: race.maturity });
  if (race.longevity)
    typed.push({
      key: 'longevity',
      label: 'Longevidade',
      value: race.longevity,
    });
  if (moves.length > 0 || race.speed) {
    typed.push({
      key: 'speed',
      label: 'Deslocamento',
      wide: true,
      value:
        moves.length > 0 ? (
          <span className={handles.raceInfoMove}>
            {moves.map(([l, v]) => (
              <span key={l}>
                <em>{l}</em>
                <b>{v}</b>
              </span>
            ))}
          </span>
        ) : (
          race.speed
        ),
    });
  }

  return (
    <aside className={sheet.raceSheet} aria-labelledby="race-h-tracos">
      <section id="tracos" className={handles.raceInfoBody}>
        <div className={handles.raceInfoHead}>
          <h2 id="race-h-tracos">Informações gerais</h2>
          {canEdit && (
            <RaceIconButton
              small
              label="Editar informações gerais"
              icon={<PencilIcon />}
              onClick={onEdit}
            />
          )}
        </div>
        {(race.epithet || race.aka) && (
          <p className={handles.raceInfoFoot}>
            {race.epithet}
            {race.epithet && race.aka ? ' · ' : ''}
            {race.aka && (
              <>
                Nome histórico: <b>{race.aka}</b>
              </>
            )}
          </p>
        )}
        <RaceTags profile={race} rarityFallback />
        {typed.length > 0 && (
          <dl className={handles.raceInfoTyped}>
            {typed.map((f) => (
              <div
                key={f.key}
                className={
                  f.wide
                    ? applyModifiers(handles.raceInfoTyped, 'wide')
                    : undefined
                }
              >
                <dt>{f.label}</dt>
                <dd data-muted={f.muted || undefined}>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {packaged && (
          <div className={handles.raceInfoApt}>
            <span>Aptidões raciais</span>
            <p>
              3 pontos, definidos pela sub-raça: 2 fixos e 1 livre. A raça não
              soma um segundo pacote.
            </p>
            <a href="#habilidades">Ver a tabela por sub-raça</a>
          </div>
        )}
        {facts.length > 0 && (
          <dl className={handles.raceInfoFacts}>
            {facts.map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {race.notes?.slice(0, 1).map((n) => (
          <p key={n} className={handles.raceInfoFoot}>
            {n}
          </p>
        ))}
      </section>
    </aside>
  );
};

export default Info;
