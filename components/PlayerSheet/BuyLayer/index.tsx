'use client';

import { useId } from 'react';
import ShopCheckout from '../../ShopCheckout';
import ChoiceBar from '../ChoiceBar';
import Browse from './Browse';
import { useBuyLayer } from './useBuyLayer';
import '@/styles/components/buyLayer.scss';

interface IProps {
  onClose: () => void;
  /** A purchase changed the sheet. */
  onSaved?: () => void;
}

/**
 * The shop over the sheet: browse, confirm and receipt, in the frame of the
 * other choice layers. It writes straight to the server and never touches the
 * staff's draft. The catalog is only downloaded when this opens.
 */
const BuyLayer = ({ onClose, onSaved }: IProps) => {
  const { checkout, have, shopOfItem } = useBuyLayer(onClose, onSaved);
  const { purchase, step } = checkout;
  const labelId = useId();

  const stack = [
    { id: 'root', label: 'Equipamento' },
    { id: 'buy', label: 'Comprar' },
    ...(step === 'shop'
      ? []
      : [{ id: 'ok', label: step === 'confirm' ? 'Confirmar' : 'Recibo' }]),
  ];

  return (
    <ShopCheckout
      checkout={checkout}
      labelId={labelId}
      header={
        <ChoiceBar
          labelId={labelId}
          playerName={checkout.sheet.name}
          verb="Comprando para"
          title="Torre Amarela"
          stack={stack}
          onBack={checkout.back}
          onLeave={checkout.askLeave}
        />
      }
      renderShop={(catalog) => (
        <Browse
          catalog={catalog}
          cart={purchase.cart}
          prices={purchase.prices}
          setPacks={purchase.setPacks}
          gil={checkout.sheet.gil}
          left={purchase.left}
          have={have}
          shopOfItem={shopOfItem}
          detailId={checkout.detailId}
          onDetail={checkout.setDetailId}
          headingRef={checkout.headingRef}
        />
      )}
    />
  );
};

export default BuyLayer;
