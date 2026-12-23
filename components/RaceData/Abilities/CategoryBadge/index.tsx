'use client';

import { useContext } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { TTraitCategory } from '@/lib/hybrid/categories';
import { matrixKey } from '@/lib/hybrid/matrix';
import RaceBadge from '../../../RaceBadge';
import Skeleton from '../../../Skeleton';
import { TraitCategoryContext } from '../../categoryContext';
import CategoryBadgeHandles from './handles';
import '@/styles/components/categoryBadge.scss';

interface IProps {
  name: string;
  /** Sub-race slug or `evolucao:<slug>`; absent for shared traits. */
  subrace?: string;
}

const BADGES: Record<
  TTraitCategory,
  { label: string; cost: number; kind?: 'own' | 'off'; title: string }
> = {
  comum: {
    label: 'Comum · 1',
    cost: 1,
    title: 'Mestiço compra por 1 ponto',
  },
  forte: {
    label: 'Forte · 2',
    cost: 2,
    kind: 'own',
    title: 'Mestiço compra por 2 pontos',
  },
  restrita: {
    label: 'Restrita',
    cost: 0,
    kind: 'off',
    title: 'Mestiço não compra; só por concessão da staff',
  },
};

/** What the trait is worth to a mixed-heritage character. Staff only. */
const CategoryBadge = ({ name, subrace }: IProps) => {
  const handles = useCssHandles(CategoryBadgeHandles);
  const context = useContext(TraitCategoryContext);
  if (!context) return null;

  if (context.loading) {
    return (
      <span className={handles.raceCategoryLoading}>
        <Skeleton>Comum · 1</Skeleton>
      </span>
    );
  }
  if (!context.categories) return null;

  const key = matrixKey({ race: context.race, subrace, name });
  if (!(key in context.categories)) {
    return (
      <RaceBadge kind="warn" title="Ainda não entra na Herança Híbrida">
        Sem classificação
      </RaceBadge>
    );
  }
  const category = context.categories[key];
  if (!category) return null;

  const { label, cost, kind, title } = BADGES[category];
  return (
    <RaceBadge kind={kind} title={title}>
      {cost > 0 && (
        <span className={handles.raceCategoryPips} aria-hidden="true">
          {Array.from({ length: cost }, (_, i) => (
            <i key={i} className={handles.raceCategoryPip} />
          ))}
        </span>
      )}
      {label}
    </RaceBadge>
  );
};

export default CategoryBadge;
