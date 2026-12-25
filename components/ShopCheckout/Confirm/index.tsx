'use client';

import type { RefObject } from 'react';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import type { TShopPurchase } from '@/hooks/useShopPurchase';
import type { ICatalog } from '@/lib/itemCatalog';
import { plural } from '@/lib/plural';
import { TrashIcon } from '../../Icons';
import InlineNotice from '../../InlineNotice';
import ItemIcon from '../../ItemIcon';
import QtyStepper from '../../PlayerSheet/QtyStepper';
import { formatNumber } from '../../PlayerSheet/sheetData';
import ConfirmHandles from './handles';
import ItemLayerHandles from '../../PlayerSheet/ItemLayer/handles';

interface IProps {
  catalog: ICatalog;
  purchase: TShopPurchase;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

/** The cart read once more, with whatever the server refused. */
const Confirm = ({ catalog, purchase, headingRef }: IProps) => {
  const handles = useCssHandles(ConfirmHandles);
  const pick = useCssHandles(ItemLayerHandles);
  const { rows, gone, prices, notice, setPacks } = purchase;

  return (
    <div className={handles.sheetBuyPaper}>
      <div>
        <h3 ref={headingRef} tabIndex={-1}>
          Confirmar a compra
        </h3>
        <p className={handles.sheetBuyLead}>
          Confira os itens e as quantidades antes de pagar.
        </p>
      </div>
      {notice && <InlineNotice tone="error">{notice}</InlineNotice>}
      {rows.length === 0 ? (
        <p className={handles.sheetBuyLead}>O carrinho está vazio.</p>
      ) : (
        <ul className={handles.sheetBuyLines}>
          {rows.map(({ item, packs, pack, qty, price, cost }) => {
            const left = gone.includes(item._id);
            const changed =
              prices[item._id] !== undefined && price !== item.price;
            return (
              <li
                key={item._id}
                className={`${handles.sheetBuyLine}${
                  left ? ` ${applyModifiers(handles.sheetBuyLine, 'gone')}` : ''
                }`}
              >
                <ItemIcon
                  icon={item.icon}
                  fallback={
                    catalog.categories.find((c) => c._id === item.categoryId)
                      ?.banner ?? null
                  }
                  size="sm"
                />
                <span className={handles.sheetBuyLineName}>
                  <b>{item.name}</b>
                  <small>
                    {left ? (
                      'fora da loja, não será cobrado'
                    ) : (
                      <>
                        {changed && (
                          <>
                            <span className={handles.sheetBuyOld}>
                              {formatNumber(Number(item.price))}
                            </span>{' '}
                          </>
                        )}
                        <span
                          className={changed ? handles.sheetBuyNew : undefined}
                        >
                          {formatNumber(price)} gil
                        </span>
                        {pack > 1
                          ? ` o pacote de ${pack} · ${plural(packs, 'pacote', 'pacotes')}`
                          : ' cada'}
                      </>
                    )}
                  </small>
                </span>
                <span className={handles.sheetBuyLineMid}>
                  {left ? (
                    <button
                      type="button"
                      className={pick.sheetPickBtn}
                      onClick={() => setPacks(item._id, 0)}
                    >
                      <TrashIcon />
                      Tirar
                    </button>
                  ) : (
                    <QtyStepper
                      value={qty}
                      step={pack}
                      min={0}
                      fixed
                      label={`Quantidade de ${item.name}`}
                      onChange={(units) => setPacks(item._id, units / pack)}
                    />
                  )}
                </span>
                <span className={handles.sheetBuyLineSum}>
                  {left ? '—' : `${formatNumber(cost)} gil`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <p className={handles.sheetBuyFinal}>
        Depois de pagar, não dá para devolver nem desfazer. A compra fica no
        Histórico da ficha, aberto a todos.
      </p>
    </div>
  );
};

export default Confirm;
