'use client';

import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import ItemTierHandles from './handles';
import '@/styles/components/itemTier.scss';

interface IProps {
  tier: string | null;
  // Rank numérico original do fórum; só aparece com `showRank`.
  rank?: number | null;
  showRank?: boolean;
}

/** Selo do tier (F a S); o rank numérico do fórum fica ao lado, se pedido. */
const ItemTier = ({ tier, rank = null, showRank = false }: IProps) => {
  const handles = useCssHandles(ItemTierHandles);
  if (!tier) {
    return (
      <span
        className={`${handles.itemTier} ${applyModifiers(handles.itemTier, 'none')}`}
        title="Sem tier no fórum"
      >
        —
      </span>
    );
  }
  return (
    <>
      <span
        className={`${handles.itemTier} ${applyModifiers(handles.itemTier, tier)}`}
        title={`Tier ${tier}${rank ? ` (rank ${rank} no fórum)` : ''}`}
      >
        {tier}
      </span>
      {showRank && rank ? (
        <span className={handles.itemTierRank}>rank {rank}</span>
      ) : null}
    </>
  );
};

export default ItemTier;
