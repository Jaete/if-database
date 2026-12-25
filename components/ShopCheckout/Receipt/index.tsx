'use client';

import type { RefObject } from 'react';
import { useCssHandles } from '@/hooks/useCssHandles';
import type { IPurchaseDone } from '@/hooks/useShopPurchase';
import type { ICatalog } from '@/lib/itemCatalog';
import { receiptDate } from '@/lib/shopCart';
import { readInventory } from '@/lib/sheetItems';
import ItemIcon from '../../ItemIcon';
import { formatNumber } from '../../PlayerSheet/sheetData';
// The receipt is the confirmation's paper, printed: same lines, same styles.
import ConfirmHandles from '../Confirm/handles';

interface IProps {
  catalog: ICatalog;
  done: IPurchaseDone;
  headingRef: RefObject<HTMLHeadingElement | null>;
}

const Receipt = ({ catalog, done, headingRef }: IProps) => {
  const handles = useCssHandles(ConfirmHandles);
  const { purchase, player, replayed } = done;
  const at = new Date(purchase.at);
  const inventory = readInventory(
    (player.equipment as { inventory?: unknown } | undefined)?.inventory
  );

  return (
    <div className={handles.sheetBuyPaper}>
      <div>
        <h3 ref={headingRef} tabIndex={-1}>
          <span className={handles.sheetBuySeal} aria-hidden="true">
            ◆
          </span>
          {replayed ? 'Compra já registrada' : 'Compra registrada'}
        </h3>
        <p className={handles.sheetBuyLead}>
          {replayed
            ? `Essa compra já tinha sido registrada em ${receiptDate(at)}. Nada foi cobrado agora. Para comprar de novo, monte o carrinho outra vez.`
            : `${purchase.location}, ${receiptDate(at)}. Os itens já estão no inventário.`}
        </p>
      </div>
      <ul className={handles.sheetBuyLines}>
        {purchase.items.map((line) => {
          const item = catalog.items.find((i) => i._id === line.itemId);
          const now = inventory
            .filter(
              (l) => l.itemId === line.itemId && !l.refine && !l.customName
            )
            .reduce((sum, l) => sum + l.qty, 0);
          const had = Math.max(0, now - line.qty);
          return (
            <li key={line.itemId} className={handles.sheetBuyLine}>
              <ItemIcon
                icon={item?.icon ?? null}
                fallback={
                  catalog.categories.find((c) => c._id === item?.categoryId)
                    ?.banner ?? null
                }
                size="sm"
              />
              <span className={handles.sheetBuyLineName}>
                <b>
                  {line.name} ×{line.qty}
                </b>
                <small>
                  {replayed
                    ? `na ficha: ${now}`
                    : had
                      ? `na ficha: ${had} → ${now}`
                      : 'novo na ficha'}
                </small>
              </span>
              <span />
              <span className={handles.sheetBuyLineSum}>
                {formatNumber((line.packs ?? 0) * (line.price ?? 0))} gil
              </span>
            </li>
          );
        })}
      </ul>
      <p className={handles.sheetBuyTotal}>
        {replayed ? 'Total daquela compra' : 'Total pago'}{' '}
        <b>{formatNumber(purchase.total)} gil</b>
      </p>
      <p className={handles.sheetBuyFinal}>Para equipar, fale com a staff.</p>
    </div>
  );
};

export default Receipt;
