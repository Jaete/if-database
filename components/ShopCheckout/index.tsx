'use client';

import type { ReactNode } from 'react';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import type { ICatalog } from '@/lib/itemCatalog';
import { useLayerFrame } from '../PlayerSheet/CatalogLayer/useLayerFrame';
import CartTray from './CartTray';
import Confirm from './Confirm';
import Receipt from './Receipt';
import type { TShopCheckout } from './useShopCheckout';
import ShopCheckoutHandles from './handles';
import CatalogLayerHandles from '../PlayerSheet/CatalogLayer/handles';
import '@/styles/components/sheetCodex.scss';
import '@/styles/components/itemLayer.scss';
import '@/styles/components/shopCheckout.scss';

interface IProps {
  checkout: TShopCheckout;
  /** Id of the element in `header` that names the dialog. */
  labelId: string;
  header: ReactNode;
  /** The first step: whatever puts items in the cart. */
  renderShop: (catalog: ICatalog) => ReactNode;
}

/** The frame of a shop purchase: what is bought, confirm, receipt and cart. */
const ShopCheckout = ({ checkout, labelId, header, renderShop }: IProps) => {
  const handles = useCssHandles(ShopCheckoutHandles);
  const frame = useCssHandles(CatalogLayerHandles);
  const { catalog, purchase, step } = checkout;
  const rootRef = useLayerFrame(checkout.back);

  const body = () => {
    if (checkout.failed) {
      return (
        <p className={frame.sheetCodexLoading}>{checkout.texts.loadFailed}</p>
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
          headingRef={checkout.headingRef}
        />
      );
    }
    if (step === 'receipt' && checkout.done) {
      return (
        <Receipt
          catalog={catalog}
          done={checkout.done}
          headingRef={checkout.headingRef}
        />
      );
    }
    return renderShop(catalog);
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
      {header}
      <div className={handles.sheetCodexBody}>{body()}</div>
      {catalog && (
        <CartTray
          step={step}
          gil={checkout.sheet.gil}
          purchase={purchase}
          receipt={checkout.done?.purchase ?? null}
          replayed={checkout.done?.replayed ?? false}
          texts={checkout.texts}
          leaving={checkout.leaving}
          onStay={checkout.stay}
          onLeave={checkout.leave}
          onDrop={checkout.drop}
          onBack={checkout.back}
          onGo={checkout.goTo}
          onPay={() => void checkout.pay()}
        />
      )}
    </div>
  );
};

export default ShopCheckout;
