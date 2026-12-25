'use client';

import { useEffect, useState } from 'react';
import { applyModifiers, useCssHandles } from '@/hooks/useCssHandles';
import { isHostMessage } from '@/hooks/useEmbedIdentity';
import { postToHost } from '@/lib/embedHost';
import InlineNotice from '../InlineNotice';
import Spinner from '../Spinner';
import Session from './Session';
import { useShopBuyer } from './useShopBuyer';
import ShopCartHandles from './handles';
import '@/styles/components/shopCart.scss';

interface IProps {
  forumOrigin: string;
}

/**
 * The cart drawer of the forum page: one iframe that identifies the reader,
 * holds the only cart and pays. The page draws the drawer around it.
 */
const ShopCart = ({ forumOrigin }: IProps) => {
  const handles = useCssHandles(ShopCartHandles);
  const { shopper, lost, recheck, reload, setGil } = useShopBuyer(forumOrigin);
  // A sheet that could buy once keeps its session: it may have just left the
  // shop and has to say so.
  const [openFor, setOpenFor] = useState<string | null>(null);
  const key = shopper?.buyer.id && `${shopper.forumUserId}:${shopper.buyer.id}`;
  if (key && shopper.buyer.canBuy && openFor !== key) setOpenFor(key);
  const live = !!key && openFor === key;

  useEffect(() => {
    if (!forumOrigin) return;
    const onMessage = (event: MessageEvent) => {
      if (!isHostMessage(event, forumOrigin, window.parent)) return;
      const { type } = event.data;
      if (type === 'host:shop-open' || type === 'host:shop-refresh') {
        recheck();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [forumOrigin, recheck]);

  // Without a session nobody can buy, and the posts must know it.
  useEffect(() => {
    if (live || (!shopper && !lost)) return;
    postToHost(forumOrigin, {
      type: 'embed:shop-state',
      canBuy: false,
      cart: {},
    });
  }, [forumOrigin, live, lost, shopper]);

  return (
    <div className={handles.shopCart}>
      {live ? (
        <Session
          key={key}
          forumOrigin={forumOrigin}
          shopper={shopper}
          onGil={setGil}
          onReload={reload}
        />
      ) : lost ? (
        <div className={handles.shopCartBody}>
          <div className={handles.shopCartEmpty}>
            <InlineNotice tone="error">
              Não foi possível confirmar sua conta no fórum. O carrinho fica
              guardado nesta aba.
            </InlineNotice>
            <button
              type="button"
              className={`${handles.shopCartBtn} ${applyModifiers(handles.shopCartBtn, 'primary')}`}
              onClick={recheck}
            >
              Tentar de novo
            </button>
            <button
              type="button"
              className={handles.shopCartBtn}
              onClick={() =>
                postToHost(forumOrigin, { type: 'embed:shop-close' })
              }
            >
              Fechar
            </button>
          </div>
        </div>
      ) : (
        <div className={handles.shopCartBody}>
          <Spinner>Abrindo o carrinho...</Spinner>
        </div>
      )}
    </div>
  );
};

export default ShopCart;
