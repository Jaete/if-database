'use client';

import type { ReactNode } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IPublicPlayer } from '@/db/players/publicFields';
import type { IHybridContext } from '@/lib/hybrid/client';
import { matrixKey } from '@/lib/hybrid/matrix';
import { originLabels } from '@/lib/hybrid/origins';
import { crestOf } from '@/lib/raceCrest';
import type { IHybridOrigin, THybridVia } from '@/lib/hybrid/rules';
import HeritageTag from '../../../HeritageTag';
import RaceCrest from '@/components/RaceCrest';
import { speedText } from '../../CreationView/HybridBuilder/format';
import PointPips from '../../PointPips';
import type { CreationPayload } from '../../CreationContext';
import MixSummaryHandles from './handles';
import '@/styles/components/mixSummary.scss';

interface IProps {
  hybrid: IHybridContext;
  parents: CreationPayload['context']['parents'];
  player: IPublicPlayer;
}

/** The mixture as the staff reads it before approving. */
const MixSummary = ({ hybrid, parents, player }: IProps) => {
  const handles = useCssHandles(MixSummaryHandles);
  const origins: IHybridOrigin[] = hybrid.origins.flatMap((origin) => {
    const race = parents.find((p) => p.slug === origin.slug);
    return race
      ? [
          {
            key: origin.key,
            race,
            subrace: origin.subrace,
            lineage: origin.lineage,
            dominant: origin.dominant,
          },
        ]
      : [];
  });
  const labels = originLabels(
    origins.map((o) => ({ race: o.race.slug, subrace: o.subrace })),
    new Map(parents.map((p) => [p.slug, p]))
  );
  const lines = origins.map(({ key, race, subrace, lineage, dominant }, i) => {
    const sub = race.subraces.find((s) => s.slug === subrace);
    const found = race.lineages?.find((l) => l.slug === lineage);
    return {
      key,
      name: labels[i],
      text: [
        race.name,
        sub ? ` · ${sub.name}` : ' · sub-raça a escolher',
        found?.element ? ` · ${found.element}, elemento dracônico` : '',
        dominant ? ', Sangue Forte' : '',
      ].join(''),
    };
  });
  const options = new Map(
    (player.abilities ?? []).flatMap((a) =>
      a?.source === 'race' && a.name && a.option
        ? [[a.name, a.option] as const]
        : []
    )
  );
  const speed = speedText(hybrid.speed);
  const size = player.lineage?.size;

  const held = (via: THybridVia) => {
    const list = hybrid.traits.filter((t) => t.via === via);
    if (list.length === 0) {
      return <p className={handles.sheetMixSummaryNote}>Nenhuma.</p>;
    }
    return (
      <ul className={handles.sheetMixSummaryList}>
        {list.map((trait) => {
          const cost =
            via === 'heritage'
              ? hybrid.offers.find(
                  (o) => matrixKey(o.ref) === matrixKey(trait.ref)
                )?.cost
              : null;
          const option = options.get(trait.ref.name);
          return (
            <li
              key={matrixKey(trait.ref)}
              className={handles.sheetMixSummaryItem}
            >
              <b>{trait.ref.name}</b>
              {cost ? (
                <span>
                  <PointPips filled={cost} total={cost} />
                  {cost} {cost === 1 ? 'ponto' : 'pontos'}
                </span>
              ) : null}
              {option && <HeritageTag>{option}</HeritageTag>}
              {!trait.effective && (
                <HeritageTag tone="warning">Sem efeito</HeritageTag>
              )}
              {trait.pendingAnatomy && (
                <HeritageTag tone="review">Aguarda a staff</HeritageTag>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  const block = (title: string, children: ReactNode) => (
    <div>
      <h4 className={handles.sheetMixSummaryTitle}>{title}</h4>
      {children}
    </div>
  );

  return (
    <div className={handles.sheetMixSummary}>
      <div className={handles.sheetMixSummaryHead}>
        <RaceCrest
          marks={origins.map((o) => ({
            name: o.race.name,
            crest: crestOf(o.race, o.subrace),
            dominant: o.dominant,
          }))}
        />
        <div>
          <p className={handles.sheetMixSummaryName}>
            {lines.length > 0
              ? `Mestiço · ${lines.map((l) => l.name).join(' e ')}`
              : 'Mestiço · origens a escolher'}
          </p>
          {lines.map((line) => (
            <p key={line.key} className={handles.sheetMixSummaryLine}>
              {line.text}
            </p>
          ))}
        </div>
      </div>
      <div className={handles.sheetMixSummaryGrid}>
        {block('Sangue Forte', held('strongBlood'))}
        {block(
          `Herança Híbrida, ${hybrid.spent} de ${hybrid.points} pontos`,
          held('heritage')
        )}
        {hybrid.traits.some((t) => t.via === 'staff') &&
          block('Concessões da staff', held('staff'))}
        {block(
          'Tamanho e deslocamento',
          <>
            <p>{size || 'A staff confirma'}</p>
            <p>{speed || 'A staff confirma'}</p>
          </>
        )}
      </div>
      {hybrid.traits.some((t) => t.pendingAnatomy) && (
        <p className={handles.sheetMixSummaryNote}>
          O que aguarda a staff só vale depois que a staff liberar.
        </p>
      )}
    </div>
  );
};

export default MixSummary;
