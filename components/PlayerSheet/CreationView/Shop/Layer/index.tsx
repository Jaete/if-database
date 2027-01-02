'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import { plural } from '@/lib/plural';
import { trapTab } from '@/lib/trapTab';
import { CloseIcon } from '../../../../Icons';
import LevelUpButton from '@/components/LevelUpButton';
import Spinner from '@/components/Spinner';
import Browse from '../../../BuyLayer/Browse';
import QtyStepper from '../../../QtyStepper';
import { formatNumber } from '../../../sheetData';
import { useShopCart } from './useShopCart';
import CreationShopLayerHandles from './handles';
import '@/styles/components/itemLayer.scss';
import '@/styles/components/buyLayer.scss';
import '@/styles/components/creationShop.scss';

interface IProps {
  budget: number | undefined;
  onClose: () => void;
}

/** The shop over the creation: the same tables of the sheet's shop. */
const Layer = ({ budget, onClose }: IProps) => {
  const handles = useCssHandles(CreationShopLayerHandles);
  const shop = useShopCart(budget);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [showCart, setShowCart] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const titleId = useId();
  const cartId = useId();
  const { rows, left } = shop;

  useEffect(() => {
    rootRef.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div
      ref={rootRef}
      tabIndex={-1}
      className={handles.crShop}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      // Read by EmbedCloseBridge: Esc does not close the forum modal.
      data-inner-open
      onKeyDown={(event) => {
        trapTab(event, event.currentTarget);
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault();
        if (detailId) setDetailId(null);
        else onClose();
      }}
    >
      <div className={handles.crShopBar}>
        <h2 id={titleId}>Loja</h2>
        <span role="status">
          Saldo <b>{formatNumber(left)}</b> de {formatNumber(budget ?? 0)} gil
        </span>
        <LevelUpButton variant="primary" onClick={onClose}>
          Concluir
        </LevelUpButton>
      </div>
      <p className={handles.crShopMsg} role="alert">
        {shop.error || shop.notice}
      </p>
      <div className={handles.crShopBody}>
        {shop.failed ? (
          <p>Não foi possível carregar a loja. Feche e tente de novo.</p>
        ) : !shop.catalog ? (
          <Spinner>Carregando a loja…</Spinner>
        ) : (
          <Browse
            catalog={shop.catalog}
            cart={shop.cart}
            prices={{}}
            setPacks={shop.setPacks}
            gil={Math.max(left, 0)}
            left={left}
            have={shop.have}
            shopOfItem={shop.shopOfItem}
            detailId={detailId}
            onDetail={setDetailId}
            headingRef={headingRef}
            strict
          />
        )}
      </div>
      <div className={handles.crShopFoot}>
        {showCart && (
          <ul id={cartId} className={handles.crShopCart}>
            {rows.map((row) => (
              <li key={row.itemId} className={handles.crShopLine}>
                <span className={handles.crShopLineName}>
                  <b>{row.name}</b>
                  <small>
                    {row.sold
                      ? `${formatNumber(row.cost)} gil`
                      : 'Saiu da loja: tire do carrinho'}
                  </small>
                </span>
                {row.sold && (
                  <QtyStepper
                    value={row.packs * row.pack}
                    step={row.pack}
                    min={0}
                    fixed
                    label={`Quantidade de ${row.name}`}
                    onChange={(units) =>
                      shop.setPacks(row.itemId, units / row.pack)
                    }
                  />
                )}
                <button
                  type="button"
                  className={handles.crShopDrop}
                  aria-label={`Tirar ${row.name} do carrinho`}
                  onClick={() => {
                    shop.setPacks(row.itemId, 0);
                    rootRef.current?.focus({ preventScroll: true });
                  }}
                >
                  <CloseIcon />
                </button>
              </li>
            ))}
            {!rows.length && (
              <li className={handles.crShopLine}>O carrinho está vazio.</li>
            )}
          </ul>
        )}
        <div className={handles.crShopTotals}>
          <button
            type="button"
            className={handles.crShopToggle}
            aria-expanded={showCart}
            aria-controls={cartId}
            onClick={() => setShowCart((v) => !v)}
          >
            Carrinho: {plural(rows.length, 'item', 'itens')} ·{' '}
            {formatNumber(shop.spent)} gil
          </button>
          <span>
            {shop.saving ? (
              <Spinner>Salvando…</Spinner>
            ) : (
              'Dá para desfazer até a aprovação.'
            )}
          </span>
        </div>
      </div>
    </div>
  );
};

export default Layer;
