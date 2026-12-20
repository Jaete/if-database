'use client';

import { useState } from 'react';
import { postToHost } from '@/lib/embedHost';
import { useCssHandles } from '@/hooks/useCssHandles';
import { useEmbedAutoHeight } from '@/hooks/useEmbedAutoHeight';
import { isImageUrl } from '@/lib/imageUrl';
import { buildItemDetailModel } from '@/lib/itemDetailModel';
import {
  displayOfCategory,
  shopIdOf,
  shopOf,
  type ICatalog,
} from '@/lib/itemCatalog';
import ItemProps from '../ItemProps';
import Cards from '../ItemCatalog/Category/Cards';
import Detail from '../ItemCatalog/Detail';
import EmbedCloseBridge from '../EmbedCloseBridge';
import ShopEmbedHandles from './handles';
import '@/styles/components/itemCatalog.scss';
import '@/styles/components/shopEmbed.scss';

interface IProps {
  catalog: ICatalog;
  categoryId: string;
  forumOrigin: string;
  // Abre o detalhe aqui mesmo em vez de pedir o modal do fórum.
  local?: boolean;
}

const noop = () => {};

/**
 * Uma categoria da loja para o iframe do fórum: os itens em cartões e o
 * detalhe numa janela por cima, que fecha no X e deixa a loja onde estava.
 */
const ShopEmbed = ({
  catalog,
  categoryId,
  forumOrigin,
  local = false,
}: IProps) => {
  const handles = useCssHandles(ShopEmbedHandles);
  const [open, setOpen] = useState<string | null>(null);
  useEmbedAutoHeight(forumOrigin);

  const category = catalog.categories.find((c) => c._id === categoryId);
  if (!category) return null;
  const items = catalog.items.filter((i) => i.categoryId === category._id);
  const item = open ? items.find((i) => i.slug === open) : undefined;
  const banner =
    category.banner && isImageUrl(category.banner) ? category.banner : null;
  const effectByKey = new Map(catalog.effects.map((e) => [e.key, e]));

  // No post do fórum o detalhe abre no modal do fórum, fora deste iframe.
  const openItem = (slug: string) => {
    if (local || window.parent === window) {
      setOpen(slug);
      return;
    }
    const picked = items.find((i) => i.slug === slug);
    if (!picked) return;
    // O fórum desenha o modal sozinho, com o detalhe já montado (sem iframe).
    postToHost(forumOrigin, {
      type: 'embed:open-item',
      model: buildItemDetailModel(picked, category, effectByKey, catalog.shops),
    });
  };

  return (
    <div className={handles.shopEmbed}>
      <EmbedCloseBridge forumOrigin={forumOrigin} />
      {banner && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          className={handles.shopEmbedBanner}
          src={banner}
          alt={`Arte da loja ${category.name}`}
        />
      )}
      <p className={handles.shopEmbedKicker}>
        {shopOf(shopIdOf(category, catalog.shops), catalog.shops).label} ·{' '}
        {items.length} {items.length === 1 ? 'item' : 'itens'}
      </p>
      <h1 className={handles.shopEmbedTitle}>{category.name}</h1>
      {category.description && (
        <p className={handles.shopEmbedDesc}>{category.description}</p>
      )}
      <ItemProps properties={category.properties} />
      <Cards
        category={category}
        items={items}
        books={displayOfCategory(category) === 'books'}
        canEdit={false}
        selected={open}
        checked={[]}
        onToggleChecked={noop}
        onOpen={openItem}
      />
      {item && (
        <Detail
          variant="modal"
          item={item}
          category={category}
          effectByKey={effectByKey}
          shops={catalog.shops}
          canEdit={false}
          suspended={false}
          onClose={() => setOpen(null)}
          onEdit={noop}
          onDelete={noop}
        />
      )}
    </div>
  );
};

export default ShopEmbed;
