'use client';

import { useId } from 'react';
import type { IPublicPlayer } from '@/db/players/publicFields';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { unlocksShop } from '@/lib/sheetLocation';
import { CoinIcon, LockIcon, PinIcon } from '../../../Icons';
import { useCatalogRequest } from '../../CatalogLayerContext';
import { useEditing } from '../../EditingContext';
import { useLevelUp } from '../../LevelUpContext';
import ShopStripHandles from './handles';

interface IProps {
  player: IPublicPlayer;
}

/** Why the owner cannot buy now; empty when the shop is open to the sheet. */
const lockedBecause = (player: IPublicPlayer): string => {
  if (player.status && player.status !== 'approved') {
    return 'Disponível depois que a ficha for aprovada.';
  }
  const location = String(player.location ?? '').trim();
  if (unlocksShop(location)) return '';
  return location
    ? `Disponível só na Torre Amarela. Você está em: ${location}.`
    : 'Disponível só na Torre Amarela. Sua ficha está sem localização: fale com a staff.';
};

/** The top of the bag: the way into the shop, or only where the sheet is. */
const ShopStrip = ({ player }: IProps) => {
  const handles = useCssHandles(ShopStripHandles);
  const textId = useId();
  const { open } = useCatalogRequest();
  const { access } = useLevelUp();
  const { isDirtyUnder } = useEditing();

  if (!access.isOwner) {
    return (
      <p
        className={`${handles.sheetShop} ${applyModifiers(handles.sheetShop, 'read')}`}
      >
        <PinIcon />
        <span className={handles.sheetShopText}>
          <span className={handles.sheetShopKey}>Localização atual</span>{' '}
          {String(player.location ?? '').trim() || 'não informada'}
        </span>
      </p>
    );
  }

  // Saving a draft made before the purchase would write the old gil and
  // inventory over it.
  const locked =
    lockedBecause(player) ||
    (isDirtyUnder('equipment')
      ? 'Salve ou descarte as alterações de equipamento antes de comprar.'
      : '');
  return (
    <div className={handles.sheetShop}>
      {locked ? <LockIcon /> : <PinIcon />}
      <p id={textId} className={handles.sheetShopText}>
        {locked || (
          <>
            <b>Torre Amarela.</b> Compre das lojas direto para o inventário, com
            o gil da ficha.
          </>
        )}
      </p>
      <button
        type="button"
        className={handles.sheetShopBtn}
        // Stays focusable so the reason above is reachable.
        aria-disabled={!!locked || undefined}
        aria-describedby={textId}
        onClick={() => !locked && open({ kind: 'buy' })}
      >
        <CoinIcon />
        Comprar
      </button>
    </div>
  );
};

export default ShopStrip;
