'use client';

import Link from 'next/link';
import type { IDiet, IFood } from '@/db/summons/summon';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import InfoRow from '../../InfoRow';
import StatSection from '../../StatSection';
import DietHandles from './handles';

interface IProps {
  diet: IDiet;
}

const GROUPS = [
  ['accepted', 'Aceitos'],
  ['preferred', 'Preferidos'],
  ['unsuitable', 'Inadequados'],
] as const;

const Diet = ({ diet }: IProps) => {
  const handles = useCssHandles(DietHandles);
  const groups = GROUPS.filter(([key]) => diet[key]?.length);
  if (!diet.type && !diet.notes && !groups.length) return null;

  const named = ({ name, itemSlug }: IFood) =>
    itemSlug ? (
      <Link
        className={handles.summonItemLink}
        href={`/items?item=${encodeURIComponent(itemSlug)}`}
      >
        {name}
      </Link>
    ) : (
      name
    );

  return (
    <StatSection title="Alimentação">
      {diet.type && <InfoRow label="Dieta:">{diet.type}</InfoRow>}
      <div className={handles.summonDiet}>
        {groups.map(([key, title]) => (
          <div
            key={key}
            className={`${handles.summonFood} ${applyModifiers(handles.summonFood, key)}`}
          >
            <h4>{title}</h4>
            <ul>
              {diet[key]!.map((food, i) => (
                <li key={i}>
                  {named(food)}
                  {food.note && <small>{food.note}</small>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {diet.notes && <p className={handles.summonDietNote}>{diet.notes}</p>}
    </StatSection>
  );
};

export default Diet;
