'use client';

import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isHostMessage } from '@/hooks/useEmbedIdentity';
import { postToHost } from '@/lib/embedHost';
import { parseShopSet } from '@/lib/shopBridge';
import { receiptDate } from '@/lib/shopCart';
import { readInventory } from '@/lib/sheetItems';
import { isPurchasable, PURCHASE_MAX_LINES } from '@/lib/sheetPurchase';
import { plural } from '@/lib/plural';
import { CoinPurseIcon, PinIcon, TrashIcon } from '../../Icons';
import InlineNotice from '../../InlineNotice';
import ItemIcon from '../../ItemIcon';
import ShopStepper from '../../ShopStepper';
import Spinner from '../../Spinner';
import { formatNumber } from '../../PlayerSheet/sheetData';
import { useShopCheckout } from '../../ShopCheckout/useShopCheckout';
import type { IShopper } from '../useShopBuyer';
import ShopCartHandles from '../handles';

interface IProps {
  forumOrigin: string;
  shopper: IShopper;
  onGil: (gil: number) => void;
  onReload: () => Promise<void>;
}

const TEXTS = {
  leave: 'Fechar',
  drop: 'Esvaziar',
  loadFailed: 'Não foi possível carregar as lojas. Recarregue a página.',
  moved:
    'Sua ficha não está mais na Torre Amarela. Nada foi cobrado. O carrinho fica guardado para quando ela voltar.',
};

// The pay button takes the place of the review button: a click meant for the
// previous one must not count.
const HOLD_MS = 400;

/** The cart, the confirmation and the receipt of one sheet. */
const Session = ({ forumOrigin, shopper, onGil, onReload }: IProps) => {
  const handles = useCssHandles(ShopCartHandles);
  const { buyer, forumUserId, read } = shopper;
  const close = () => postToHost(forumOrigin, { type: 'embed:shop-close' });

  const checkout = useShopCheckout({
    sheet: {
      id: buyer.id!,
      name: buyer.name ?? '',
      gil: buyer.gil ?? 0,
      inventory: buyer.inventory,
    },
    texts: TEXTS,
    onClose: close,
    onBought: (done) => {
      const equipment = done.player.equipment as { gil?: unknown } | undefined;
      onGil(Number(equipment?.gil) || 0);
      void onReload();
    },
    onGil,
    onRefresh: () => void onReload(),
    onSignedOut: () => void onReload(),
    persist: { forumUserId },
  });
  const { catalog, purchase, step, done, headingRef } = checkout;
  const { rows, payable, total, left, paying, blocked, moved, gone } = purchase;
  const canBuy = buyer.canBuy && !moved;
  // Nothing left to pay here. An unanswered payment can still be asked again:
  // the server replays it wherever the sheet is.
  const leftShop = moved || (!buyer.canBuy && !purchase.netFailed);
  const notice = leftShop ? TEXTS.moved : purchase.notice;

  // Back in the shop: the old refusal no longer holds.
  const lastRead = useRef(read);
  useEffect(() => {
    if (lastRead.current === read) return;
    lastRead.current = read;
    if (buyer.canBuy && purchase.moved) {
      purchase.dismiss();
      checkout.goTo('shop');
    }
  });

  // The posts and the drawer frame follow this cart.
  const sent = useRef('');
  useEffect(() => {
    if (!catalog) return;
    const state = {
      canBuy,
      cart: Object.fromEntries(rows.map((r) => [r.item._id, r.packs])),
      count: rows.length,
      total,
      short: Math.max(0, -left),
      view:
        step === 'shop'
          ? 'cart'
          : step === 'receipt' && done?.replayed
            ? 'replayed'
            : step,
      paying,
    };
    const next = JSON.stringify(state);
    if (next === sent.current) return;
    sent.current = next;
    postToHost(forumOrigin, { type: 'embed:shop-state', ...state });
  });

  const onHost = useRef<(data: Record<string, unknown>) => void>(() => {});
  useEffect(() => {
    onHost.current = (data) => {
      if (paying) return;
      if (data.type === 'host:shop-closed') {
        if (step === 'shop' && moved) return;
        if (!moved) purchase.dismiss();
        if (step !== 'shop') checkout.goTo('shop');
        return;
      }
      if (data.type !== 'host:shop-set' || !canBuy || !catalog) return;
      const set = parseShopSet(data);
      const item = set && catalog.items.find((i) => i._id === set.itemId);
      if (!set || !item || !isPurchasable(item)) return;
      purchase.setPacks(set.itemId, set.packs);
      if (step !== 'shop') checkout.goTo('shop');
    };
  });
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (!isHostMessage(event, forumOrigin, window.parent)) return;
      onHost.current(event.data);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        postToHost(forumOrigin, { type: 'embed:shop-close' });
      }
    };
    window.addEventListener('message', onMessage);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('message', onMessage);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [forumOrigin]);

  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = performance.now();
  }, [step]);

  // The pay button is gone and took the focus with it.
  useEffect(() => {
    if (blocked) headingRef.current?.focus();
  }, [blocked, headingRef]);
  useEffect(() => {
    if (leftShop && document.hasFocus()) headingRef.current?.focus();
  }, [leftShop, headingRef]);

  if (checkout.failed || !catalog) {
    return (
      <div className={handles.shopCartBody}>
        {checkout.failed ? (
          <InlineNotice tone="error">{TEXTS.loadFailed}</InlineNotice>
        ) : (
          <Spinner>Carregando as lojas...</Spinner>
        )}
      </div>
    );
  }

  const receipt = step === 'receipt' ? done : null;
  const confirming = step === 'confirm';
  const inventory = readInventory(
    (receipt?.player.equipment as { inventory?: unknown } | undefined)
      ?.inventory
  );

  const icon = (itemId: string) => {
    const item = catalog.items.find((i) => i._id === itemId);
    return (
      <ItemIcon
        icon={item?.icon ?? null}
        fallback={
          catalog.categories.find((c) => c._id === item?.categoryId)?.banner ??
          null
        }
        size="sm"
      />
    );
  };

  const lines = () => (
    <ul className={handles.shopCartLines}>
      {rows.map(({ item, packs, pack, qty, price, cost }) => {
        const out = gone.includes(item._id);
        const changed =
          purchase.prices[item._id] !== undefined && price !== item.price;
        return (
          <li
            key={item._id}
            className={`${handles.shopCartLine}${
              out ? ` ${applyModifiers(handles.shopCartLine, 'gone')}` : ''
            }`}
          >
            {icon(item._id)}
            <span className={handles.shopCartName}>
              <b>
                {confirming || leftShop ? `${item.name} ×${qty}` : item.name}
              </b>
              <small>
                {out ? (
                  'Fora da loja, não será cobrado'
                ) : (
                  <>
                    {changed ? (
                      <>
                        <s className={handles.shopCartOld}>
                          {formatNumber(Number(item.price))}
                        </s>{' '}
                        <mark className={handles.shopCartNew}>
                          {formatNumber(price)} gil
                        </mark>
                      </>
                    ) : (
                      `${formatNumber(price)} gil`
                    )}
                    {pack > 1 ? ` o pacote de ${pack}` : ' cada'}
                  </>
                )}
              </small>
            </span>
            <span className={handles.shopCartSum}>
              {out ? '—' : `${formatNumber(cost)} gil`}
            </span>
            {!confirming && !leftShop && (
              <span className={handles.shopCartCtl}>
                {out ? (
                  <span />
                ) : (
                  <ShopStepper
                    name={item.name}
                    packs={packs}
                    pack={pack}
                    min={1}
                    onChange={(next) => purchase.setPacks(item._id, next)}
                  />
                )}
                <button
                  type="button"
                  className={handles.shopCartTrash}
                  aria-label={`Tirar ${item.name}`}
                  title="Tirar"
                  onClick={() => {
                    purchase.setPacks(item._id, 0);
                    headingRef.current?.focus();
                  }}
                >
                  <TrashIcon />
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );

  const sums = (entries: [string, string][], last: 'left' | 'short') => (
    <dl className={handles.shopCartSums} aria-live="polite">
      {entries.map(([label, value], i) => (
        <div
          key={label}
          className={`${handles.shopCartSumCell}${
            i === entries.length - 1
              ? ` ${applyModifiers(handles.shopCartSumCell, last)}`
              : ''
          }`}
        >
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );

  const account = () =>
    sums(
      [
        ['Seu gil', formatNumber(buyer.gil ?? 0)],
        ['Total', total ? `−${formatNumber(total)}` : '0'],
        left < 0
          ? ['Faltam', formatNumber(-left)]
          : ['Fica com', formatNumber(left)],
      ],
      left < 0 ? 'short' : 'left'
    );

  const button = (
    key: string,
    label: ReactNode,
    onClick: () => void,
    primary = false,
    disabled = false
  ) => (
    <button
      key={key}
      type="button"
      className={`${handles.shopCartBtn}${
        primary ? ` ${applyModifiers(handles.shopCartBtn, 'primary')}` : ''
      }`}
      disabled={disabled}
      onClick={({ detail }) => {
        // `detail` is 0 for the keyboard, above 1 for the rest of a double click.
        const stray =
          detail > 1 ||
          (detail > 0 && performance.now() - shownAt.current < HOLD_MS);
        if (!stray) onClick();
      }}
    >
      {label}
    </button>
  );

  const unpayable =
    left < 0 || !payable.length || payable.length > PURCHASE_MAX_LINES;

  const body = () => {
    if (receipt) {
      const at = receiptDate(new Date(receipt.purchase.at));
      return (
        <>
          <p className={handles.shopCartLead}>
            {receipt.replayed
              ? `Essa compra já tinha sido registrada em ${at}. Nada foi cobrado agora. Para comprar de novo, monte o carrinho outra vez.`
              : `${receipt.purchase.location}, ${at}. Os itens já estão no inventário.`}
          </p>
          <ul className={handles.shopCartLines}>
            {receipt.purchase.items.map((line) => {
              const now = inventory
                .filter(
                  (l) => l.itemId === line.itemId && !l.refine && !l.customName
                )
                .reduce((sum, l) => sum + l.qty, 0);
              const had = Math.max(0, now - line.qty);
              return (
                <li key={line.itemId} className={handles.shopCartLine}>
                  {icon(line.itemId)}
                  <span className={handles.shopCartName}>
                    <b>
                      {line.name} ×{line.qty}
                    </b>
                    <small>
                      {receipt.replayed
                        ? `na ficha: ${now}`
                        : had
                          ? `na ficha: ${had} → ${now}`
                          : 'novo na ficha'}
                    </small>
                  </span>
                  <span className={handles.shopCartSum}>
                    {formatNumber((line.packs ?? 0) * (line.price ?? 0))} gil
                  </span>
                </li>
              );
            })}
          </ul>
          <p className={handles.shopCartFinal}>
            Para equipar, fale com a staff.
          </p>
        </>
      );
    }
    if (!rows.length) {
      return (
        <div className={handles.shopCartEmpty}>
          {notice && <InlineNotice tone="error">{notice}</InlineNotice>}
          <CoinPurseIcon />
          <h3>O carrinho está vazio</h3>
          {!leftShop && (
            <p>
              Use o botão Adicionar nos itens das postagens. Dá para juntar
              itens de várias lojas.
            </p>
          )}
          {button('back', 'Voltar às lojas', close)}
        </div>
      );
    }
    return (
      <>
        {notice ? (
          <InlineNotice tone="error">{notice}</InlineNotice>
        ) : (
          confirming && (
            <p className={handles.shopCartLead}>
              Confira os itens e as quantidades antes de pagar.
            </p>
          )
        )}
        {lines()}
        {confirming && (
          <p className={handles.shopCartFinal}>
            Depois de pagar, não dá para devolver nem desfazer. A compra fica no
            Histórico da ficha, aberto a todos.
          </p>
        )}
      </>
    );
  };

  const foot = () => {
    if (receipt) {
      const { purchase: bought, replayed } = receipt;
      return (
        <>
          {replayed
            ? sums(
                [
                  ['Cobrado agora', '0'],
                  ['Seu gil', formatNumber(buyer.gil ?? 0)],
                ],
                'left'
              )
            : sums(
                [
                  ['Tinha', formatNumber(bought.gilBefore)],
                  ['Pagou', `−${formatNumber(bought.total)}`],
                  ['Gil agora', formatNumber(bought.gilAfter)],
                ],
                'left'
              )}
          <div className={handles.shopCartActs}>
            {button('more', 'Comprar mais', () => {
              checkout.goTo('shop');
              close();
            })}
            {button(
              'sheet',
              'Abrir a ficha',
              () =>
                postToHost(forumOrigin, {
                  type: 'embed:shop-sheet',
                  id: buyer.id,
                }),
              true
            )}
          </div>
        </>
      );
    }
    if (!rows.length) return null;
    return (
      <>
        {account()}
        <div className={handles.shopCartActs}>
          {leftShop || blocked ? (
            button('close', 'Fechar', close, true)
          ) : confirming ? (
            <>
              {button('back', 'Voltar', checkout.back, unpayable, paying)}
              {button(
                'pay',
                paying ? (
                  <Spinner>Pagando...</Spinner>
                ) : purchase.netFailed ? (
                  'Tentar de novo'
                ) : (
                  `Pagar ${formatNumber(total)} gil`
                ),
                () => void checkout.pay(),
                !unpayable,
                !purchase.canPay
              )}
            </>
          ) : (
            <>
              {button('empty', 'Esvaziar', () => {
                purchase.empty();
                headingRef.current?.focus();
              })}
              {button(
                'review',
                'Revisar compra',
                () => checkout.goTo('confirm'),
                true,
                unpayable
              )}
            </>
          )}
        </div>
      </>
    );
  };

  const footer = foot();

  return (
    <>
      {!receipt && (
        <div className={handles.shopCartBuyer}>
          <div>
            <b className={handles.shopCartBuyerName}>{buyer.name}</b>
            <span className={handles.shopCartBuyerPlace}>
              <PinIcon />
              {canBuy ? 'Torre Amarela' : 'Fora da Torre Amarela'}
            </span>
          </div>
          {!rows.length && (
            <dl className={handles.shopCartPurse}>
              <dt>Seu gil</dt>
              <dd>{formatNumber(buyer.gil ?? 0)}</dd>
            </dl>
          )}
        </div>
      )}
      {/* Takes the focus on each change of view; the forum bar names it. */}
      <div
        ref={headingRef as React.RefObject<HTMLDivElement>}
        className={handles.shopCartBody}
        tabIndex={-1}
        role="region"
        aria-label={
          receipt
            ? 'Compra registrada'
            : confirming
              ? 'Confirmar a compra'
              : `Carrinho, ${plural(rows.length, 'item', 'itens')}`
        }
      >
        {body()}
      </div>
      {footer && <div className={handles.shopCartFoot}>{footer}</div>}
    </>
  );
};

export default Session;
