'use client';

import { useEffect, useId, useRef } from 'react';
import type { MouseEvent, ReactNode } from 'react';
import { useCssHandles, applyModifiers } from '@/hooks/useCssHandles';
import type { TShopPurchase } from '@/hooks/useShopPurchase';
import type { IPurchaseReceipt } from '@/services/sheetPurchase.service';
import { plural } from '@/lib/plural';
import Spinner from '../../Spinner';
import { formatNumber } from '../../PlayerSheet/sheetData';
import type { ICheckoutTexts, TBuyStep } from '../useShopCheckout';
import CartTrayHandles from './handles';
import TrayHandles from '../../PlayerSheet/Tray/handles';

interface IProps {
  step: TBuyStep;
  gil: number;
  purchase: TShopPurchase;
  receipt: IPurchaseReceipt | null;
  /** The receipt is of a purchase made before: nothing was charged now. */
  replayed: boolean;
  /** Asking whether to drop the cart on the way out. */
  leaving: boolean;
  texts: ICheckoutTexts;
  onStay: () => void;
  onLeave: () => void;
  /** Leave and drop the cart. */
  onDrop: () => void;
  onBack: () => void;
  onGo: (step: TBuyStep) => void;
  onPay: () => void;
}

const NAMED = 3;

// The actions swap under the pointer (the pay button takes the place of the
// review button): a click meant for the previous one must not count.
const HOLD_MS = 400;

/** The foot of the shop: the account and what to do next. */
const CartTray = ({
  step,
  gil,
  purchase,
  receipt,
  replayed,
  leaving,
  texts,
  onStay,
  onLeave,
  onDrop,
  onBack,
  onGo,
  onPay,
}: IProps) => {
  const handles = useCssHandles(CartTrayHandles);
  const tray = useCssHandles(TrayHandles);
  const { rows, total, left, paying, blocked } = purchase;
  const count = rows.length;
  const items = plural(count, 'item', 'itens');
  const warningId = useId();
  const actsRef = useRef<HTMLDivElement>(null);
  const shownAt = useRef(0);

  useEffect(() => {
    shownAt.current = performance.now();
  }, [step, leaving]);

  // The question takes the focus, on the answer that loses nothing.
  useEffect(() => {
    if (leaving) actsRef.current?.querySelector('button')?.focus();
  }, [leaving]);

  /** `detail` is 0 for the keyboard, above 1 for the rest of a double click. */
  const isStray = ({ detail }: MouseEvent) =>
    detail > 1 || (detail > 0 && performance.now() - shownAt.current < HOLD_MS);

  const sums = (entries: [string, string][], short = false) => (
    <dl className={handles.sheetBuySums} aria-live="polite">
      {entries.map(([label, value], i) => (
        <div
          key={label}
          className={`${handles.sheetBuySum}${
            i === entries.length - 1
              ? ` ${applyModifiers(handles.sheetBuySum, short ? 'short' : 'left')}`
              : ''
          }`}
        >
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );

  const button = (
    key: string,
    label: ReactNode,
    onClick: () => void,
    variant: 'primary' | 'ghost' | 'danger',
    disabled = false
  ) => (
    <button
      key={key}
      type="button"
      className={`${tray.sheetCodexTrayBtn} ${applyModifiers(tray.sheetCodexTrayBtn, variant)}`}
      disabled={disabled}
      aria-describedby={leaving ? warningId : undefined}
      onClick={(event) => {
        if (!isStray(event)) onClick();
      }}
    >
      {label}
    </button>
  );

  // The pay button is gone and took the focus with it.
  useEffect(() => {
    if (!blocked) return;
    actsRef.current
      ?.querySelector<HTMLButtonElement>('button:not(:disabled)')
      ?.focus();
  }, [blocked]);

  const main = () => {
    if (leaving) {
      return (
        <p id={warningId} className={tray.sheetCodexTrayChange}>
          Há {items} no carrinho e nada foi pago. Sair agora esvazia o carrinho.
        </p>
      );
    }
    if (step === 'receipt' && receipt) {
      if (replayed) {
        return sums([
          ['Cobrado agora', '0'],
          ['Seu gil', formatNumber(gil)],
        ]);
      }
      return sums([
        ['Tinha', formatNumber(receipt.gilBefore)],
        ['Pagou', `−${formatNumber(receipt.total)}`],
        ['Gil agora', formatNumber(receipt.gilAfter)],
      ]);
    }
    const named = rows
      .slice(0, NAMED)
      .map((row) => `${row.item.name} ×${row.qty}`)
      .join(', ');
    return (
      <>
        {sums(
          [
            ['Seu gil', formatNumber(gil)],
            ['Total', total ? `−${formatNumber(total)}` : '0'],
            left < 0
              ? ['Faltam', formatNumber(-left)]
              : ['Fica com', formatNumber(left)],
          ],
          left < 0
        )}
        {step === 'shop' && (
          <p className={handles.sheetBuyCart}>
            {count ? (
              <>
                <b>{items}:</b> {named}
                {count > NAMED && ` e mais ${count - NAMED}`}
              </>
            ) : (
              'Carrinho vazio.'
            )}
          </p>
        )}
      </>
    );
  };

  const actions = () => {
    if (leaving) {
      return (
        <>
          {button('stay', 'Continuar comprando', onStay, 'ghost')}
          {button('drop', texts.drop, onDrop, 'danger')}
        </>
      );
    }
    if (step === 'receipt') {
      return (
        <>
          {button('more', 'Comprar mais', () => onGo('shop'), 'ghost')}
          {button('sheet', texts.leave, onLeave, 'primary')}
        </>
      );
    }
    if (step === 'confirm') {
      return (
        <>
          {button(
            'back',
            'Voltar às lojas',
            onBack,
            'ghost',
            paying || blocked
          )}
          {blocked
            ? button('sheet', texts.leave, onLeave, 'primary')
            : button(
                'pay',
                paying ? (
                  <Spinner>Pagando...</Spinner>
                ) : purchase.netFailed ? (
                  'Tentar de novo'
                ) : (
                  `Pagar ${formatNumber(total)} gil`
                ),
                onPay,
                'primary',
                !purchase.canPay
              )}
        </>
      );
    }
    return (
      <>
        {button('empty', 'Esvaziar', purchase.empty, 'ghost', count === 0)}
        {button(
          'review',
          'Revisar compra',
          () => onGo('confirm'),
          'primary',
          count === 0
        )}
      </>
    );
  };

  return (
    <section
      className={`${tray.sheetCodexTray} ${handles.sheetBuyTray}`}
      aria-label="Carrinho"
    >
      <div className={tray.sheetCodexTrayMain}>{main()}</div>
      <div ref={actsRef} className={tray.sheetCodexTrayActs}>
        {actions()}
      </div>
    </section>
  );
};

export default CartTray;
