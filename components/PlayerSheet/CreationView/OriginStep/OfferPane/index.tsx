'use client';

import { useState, type ReactNode } from 'react';
import Image from 'next/image';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IOriginView } from '@/lib/crossEvolution';
import { ATTRIBUTES } from '@/lib/creation';
import { ATTRIBUTE_CAP, ATTRIBUTE_LABELS } from '@/lib/levelUp';
import LevelUpButton from '@/components/LevelUpButton';
import LevelUpViewHandles from '../../../LevelUpView/handles';
import EvolutionChips from '../../EvolutionChips';
import OriginAudit from '../OriginAudit';
import Confirm from './Confirm';
import OfferPaneHandles from './handles';

interface IProps {
  offer: NonNullable<IOriginView['offer']>;
  roll: IOriginView['roll'];
  disabled: boolean;
  busy: boolean;
  onAnswer: (accept: boolean) => Promise<boolean>;
  /** The staff correction block, when the viewer is staff. */
  children?: ReactNode;
}

/** The evolution the roll offers, with everything it changes. */
const OfferPane = ({
  offer,
  roll,
  disabled,
  busy,
  onAnswer,
  children,
}: IProps) => {
  const lu = useCssHandles(LevelUpViewHandles);
  const handles = useCssHandles(OfferPaneHandles);
  const [ask, setAsk] = useState<null | 'accept' | 'refuse'>(null);
  const { evolution, bonus } = offer;
  const boosted = ATTRIBUTES.filter((key) => bonus[key]);

  return (
    <div className={`${lu.luContent} ${lu.luContent}--single`}>
      <div className={`${lu.luPane} ${handles.crOfferPane}`}>
        <div className={handles.crOfferTop}>
          {evolution.image && (
            <Image
              className={handles.crOfferArt}
              src={evolution.image}
              alt={`Capa da evolução ${evolution.name}`}
              width={1672}
              height={941}
              unoptimized
            />
          )}
          <div className={handles.crOfferText}>
            {roll && (
              <span className={handles.crOfferKick}>
                {roll.face} no dado · {roll.city.name}
              </span>
            )}
            <h3>{evolution.name}</h3>
            {evolution.epithet && <em>{evolution.epithet}</em>}
            <p>
              A origem sorteada permite aceitar esta evolução racial. Ela se
              soma à raça que você escolher.
            </p>
            <EvolutionChips bonus={bonus} unarmedDice={evolution.unarmedDice} />
            {roll && <OriginAudit roll={roll} />}
          </div>
        </div>
        <div className={handles.crOfferTraits}>
          {evolution.traits.map((trait) => {
            const [first, ...rest] = trait.description.split(/\n\s*\n/);
            return (
              <article key={trait.name} className={lu.luGain}>
                <span className={lu.luGainKey}>Característica</span>
                <span className={lu.luGainValue}>{trait.name}</span>
                <p>{first}</p>
                {rest.length > 0 && (
                  <details>
                    <summary>Ler tudo</summary>
                    <p>{rest.join('\n\n')}</p>
                  </details>
                )}
              </article>
            );
          })}
        </div>
        <ul className={handles.crOfferKeep}>
          <li>
            <b>Não muda:</b> raça, sub-raça, tamanho, deslocamento, classe e
            história continuam como você escolher.
          </li>
          {boosted.length > 0 && (
            <li>
              <b>Teto de {ATTRIBUTE_CAP}:</b> se{' '}
              {boosted.map((key) => ATTRIBUTE_LABELS[key][0]).join(' ou ')}{' '}
              passar de {ATTRIBUTE_CAP} com o bônus, você redistribui os valores
              no passo Atributos antes de enviar.
            </li>
          )}
        </ul>
        {children}
        <div className={handles.crOfferBar}>
          <span>
            A resposta é definitiva. Sem ela a ficha não pode ser enviada.
          </span>
          <div>
            <LevelUpButton
              size="lg"
              disabled={disabled || busy}
              onClick={() => setAsk('refuse')}
            >
              Recusar
            </LevelUpButton>
            <LevelUpButton
              variant="primary"
              size="lg"
              disabled={disabled || busy}
              onClick={() => setAsk('accept')}
            >
              Aceitar a evolução
            </LevelUpButton>
          </div>
        </div>
      </div>
      {ask && (
        <Confirm
          accept={ask === 'accept'}
          name={evolution.name}
          busy={busy}
          onCancel={() => setAsk(null)}
          onConfirm={async () => {
            await onAnswer(ask === 'accept');
            setAsk(null);
          }}
        >
          <li>
            <b>É definitivo.</b>{' '}
            {ask === 'accept'
              ? 'Depois de aceitar, só a staff pode tirar a evolução.'
              : 'A oferta não volta e a origem não é rolada de novo.'}
          </li>
          {ask === 'accept' ? (
            <li>
              {boosted
                .map((key) => `${ATTRIBUTE_LABELS[key][0]} +${bonus[key]}`)
                .join(' e ')}{' '}
              {boosted.length > 0 && 'entram no passo Atributos'}
              {evolution.unarmedDice &&
                `, e o ataque desarmado passa a ${evolution.unarmedDice} + FOR`}
              .
            </li>
          ) : (
            <li>
              A origem não muda. Só você e a staff veem que a oferta foi
              recusada.
            </li>
          )}
        </Confirm>
      )}
    </div>
  );
};

export default OfferPane;
