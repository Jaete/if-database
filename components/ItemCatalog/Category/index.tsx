'use client';

import { useCssHandles } from '@/hooks/useCssHandles';
import { isImageUrl } from '@/lib/imageUrl';
import { displayOf, shopOf } from '@/lib/itemCatalog';
import { PencilIcon } from '../../Icons';
import ItemButton from '../../ItemButton';
import ItemClamp from '../../ItemClamp';
import ItemProps from '../../ItemProps';
import type { IGroup } from '../useItemCatalog';
import Cards from './Cards';
import Table from './Table';
import ItemCategoryHandles from './handles';

interface IProps {
  group: IGroup;
  canEdit: boolean;
  selected: string | null;
  onOpen: (slug: string) => void;
  onEditItem: (slug: string) => void;
  onDeleteItem: (slug: string) => void;
  onEditCategory: (key: string) => void;
}

/** Uma categoria: a prancha da arte, o texto do fórum e os itens dela. */
const Category = ({
  group,
  canEdit,
  selected,
  onOpen,
  onEditItem,
  onDeleteItem,
  onEditCategory,
}: IProps) => {
  const handles = useCssHandles(ItemCategoryHandles);
  const { category, items, all } = group;
  const display = displayOf(category.kind);
  const shop = shopOf(category.topic);
  const banner =
    category.banner && isImageUrl(category.banner) ? category.banner : null;

  return (
    <section className={handles.itemCat} id={`item-cat-${category._id}`}>
      <header className={handles.itemCatHead}>
        <span
          className={handles.itemCatPlate}
          style={
            banner
              ? { backgroundImage: `url(${JSON.stringify(banner)})` }
              : undefined
          }
          role="img"
          aria-label={`Arte da categoria ${category.name}`}
        />
        <div className={handles.itemCatBody}>
          <p className={handles.itemCatShop}>
            <span className={handles.itemCatOrn} aria-hidden="true">
              ◆
            </span>
            {shop.label} · {items.length}{' '}
            {items.length === 1 ? 'item' : 'itens'}
          </p>
          <h2 className={handles.itemCatName}>{category.name}</h2>
          {category.description ? (
            <ItemClamp
              className={handles.itemCatDesc}
              text={category.description}
              lines={2}
            />
          ) : (
            <p className={handles.itemCatEmpty}>
              Sem descrição no tópico do fórum.
            </p>
          )}
          <ItemProps properties={category.properties} />
        </div>
        {canEdit && (
          <ItemButton
            className={handles.itemCatEdit}
            variant="ghost"
            small
            icon={<PencilIcon />}
            onClick={() => onEditCategory(category.key)}
          >
            Categoria
          </ItemButton>
        )}
      </header>
      {display === 'table' ? (
        <Table
          category={category}
          items={items}
          all={all}
          canEdit={canEdit}
          selected={selected}
          onOpen={onOpen}
          onEdit={onEditItem}
          onDelete={onDeleteItem}
        />
      ) : (
        <Cards
          category={category}
          items={items}
          books={display === 'books'}
          canEdit={canEdit}
          selected={selected}
          onOpen={onOpen}
        />
      )}
    </section>
  );
};

export default Category;
