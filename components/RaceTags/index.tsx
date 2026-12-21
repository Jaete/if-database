'use client';

import type { IRaceProfile } from '@/db/races/race.d';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { ACCESS_LABEL, exclusiveOf, rarityLevel } from '@/lib/raceView';
import RaceBadge from '../RaceBadge';
import RaceTagsHandles from './handles';
import '@/styles/components/raceTags.scss';

interface IProps {
  profile: Pick<
    IRaceProfile,
    'access' | 'rarity' | 'exclusiveOf' | 'facts' | 'availability'
  >;
  /** Sem raridade escrita: mostra "Sem definição" (a ficha da raça). */
  rarityFallback?: boolean;
  /** Evolução: sinaliza que não faz parte da criação. */
  outOfCreation?: boolean;
}

/** As etiquetas de acesso, raridade e disponibilidade por sexo. */
const RaceTags = ({ profile, rarityFallback, outOfCreation }: IProps) => {
  const handles = useCssHandles(RaceTagsHandles);
  const { access, rarity, availability } = profile;
  const level = rarityLevel(rarity);
  const owner = access === 'exclusivo' ? exclusiveOf(profile) : undefined;
  const restricted = access === 'restrito' || access === 'exclusivo';
  const tag = handles.raceTag;
  const hasAny = access || rarity || rarityFallback || availability?.sex;
  if (!hasAny && !outOfCreation) return null;

  return (
    <span className={handles.raceTags}>
      {access && (
        <span
          className={`${tag}${
            restricted ? ` ${applyModifiers(tag, 'alert')}` : ''
          }`}
        >
          <small>Acesso</small>
          {owner ? `Exclusivo de ${owner}` : ACCESS_LABEL[access]}
        </span>
      )}
      {(rarity || rarityFallback) && (
        <span
          className={tag}
          title={level ? `Raridade ${level} de 5` : undefined}
        >
          <small>Raridade</small>
          {level && (
            <span className={handles.raceTagMeter} aria-hidden="true">
              {[1, 2, 3, 4, 5].map((k) => (
                <i key={k} data-on={k <= level || undefined} />
              ))}
            </span>
          )}
          {rarity || 'Sem definição'}
        </span>
      )}
      {availability?.sex && (
        <span className={handles.raceTagSex}>
          <small>Criação</small>
          Só {availability.sex === 'M' ? 'masculinos' : 'femininas'}
        </span>
      )}
      {outOfCreation && <RaceBadge kind="off">Fora da criação</RaceBadge>}
    </span>
  );
};

export default RaceTags;
