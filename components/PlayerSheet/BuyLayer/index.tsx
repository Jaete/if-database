'use client';

import { useId } from 'react';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import ChoiceBar from '../ChoiceBar';
import { useLayerFrame } from '../CatalogLayer/useLayerFrame';
import Browse from './Browse';
import CartTray from './CartTray';
import Confirm from './Confirm';
import Receipt from './Receipt';
import { useBuyLayer } from './useBuyLayer';
import BuyLayerHandles from './handles';
import CatalogLayerHandles from '../CatalogLayer/handles';
import '@/styles/components/sheetCodex.scss';
import '@/styles/components/itemLayer.scss';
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
  const handles = useCssHandles(BuyLayerHandles);
  const frame = useCssHandles(CatalogLayerHandles);
  const state = useBuyLayer(onClose, onSaved);
  const { catalog, purchase, step } = state;
  const labelId = useId();
  const rootRef = useLayerFrame(state.back);

  const stack = [
    { id: 'root', label: 'Equipamento' },
    { id: 'buy', label: 'Comprar' },
    ...(step === 'shop'
      ? []
      : [{ id: 'ok', label: step === 'confirm' ? 'Confirmar' : 'Recibo' }]),
  ];

  const body = () => {
    if (state.failed) {
      return (
        <p className={frame.sheetCodexLoading}>
          Não foi possível carregar as lojas. Volte à ficha e tente de novo.
        </p>
      );
    }
    if (!catalog) {
      return <p className={frame.sheetCodexLoading}>Carregando as lojas...</p>;
    }
    if (step === 'confirm') {
      return (
        <Confirm
          catalog={catalog}
          purchase={purchase}
          headingRef={state.headingRef}
        />
      );
    }
    if (step === 'receipt' && state.done) {
      return (
        <Receipt
          catalog={catalog}
          done={state.done}
          headingRef={state.headingRef}
        />
      );
    }
    return (
      <Browse
        catalog={catalog}
        cart={purchase.cart}
        prices={purchase.prices}
        setPacks={purchase.setPacks}
        gil={state.gil}
        left={purchase.left}
        have={state.have}
        shopOfItem={state.shopOfItem}
        detailId={state.detailId}
        onDetail={state.setDetailId}
        headingRef={state.headingRef}
      />
    );
  };

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={`${handles.sheetCodex} ${applyModifiers(handles.sheetCodex, 'buy')}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      // Read by EmbedCloseBridge: Esc does not close the forum modal.
      data-inner-open
    >
      <ChoiceBar
        labelId={labelId}
        playerName={state.playerName}
        verb="Comprando para"
        title="Torre Amarela"
        stack={stack}
        onBack={state.back}
        onLeave={state.askLeave}
      />
      <div className={handles.sheetCodexBody}>{body()}</div>
      {catalog && (
        <CartTray
          step={step}
          gil={state.gil}
          purchase={purchase}
          receipt={state.done?.purchase ?? null}
          leaving={state.leaving}
          onStay={state.stay}
          onLeave={state.leave}
          onBack={state.back}
          onGo={state.goTo}
          onPay={() => void state.pay()}
        />
      )}
    </div>
  );
};

export default BuyLayer;
