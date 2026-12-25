import type { Metadata } from 'next';
import ShopCart from '@/components/ShopCart';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Carrinho' };

/** The one iframe of the forum's cart drawer (loja-carrinho.js). */
export default function EmbedShopCartPage() {
  return (
    <main>
      <ShopCart forumOrigin={process.env.FORUM_ORIGIN ?? ''} />
    </main>
  );
}
